/*
 * Regression tests for the review fixes on the group rooms PR (race conditions, access after leaving, lock lifetime,
 * idempotent sends, rate limiting). The storage fake mirrors Azure: Merge upserts create missing rows, updateEntity
 * returns 404 for missing rows and 412 for stale ETags.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpRequest } from "@azure/functions";
import { createHandlers } from "@api/http";
import type { RealtimeService } from "@api/server/realtime";
import {
  createAzureStorageChatStore,
  type AppendMessageInput,
  type ChatStore,
  type StorageProvider,
  type TableLike
} from "@api/server/chat-store";

type Row = { partitionKey: string; rowKey: string } & Record<string, unknown>;

function createProvider() {
  const tables = new Map<string, Map<string, Row>>();
  let version = 0;
  const key = (pk: string, rk: string) => `${pk}::${rk}`;
  const notFound = () => Object.assign(new Error("Not found"), { statusCode: 404 });

  function table(name: string): TableLike {
    let rows = tables.get(name);
    if (!rows) { rows = new Map(); tables.set(name, rows); }
    const store = rows;
    return {
      async getEntity<T extends object>(pk: string, rk: string): Promise<T> {
        const found = store.get(key(pk, rk));
        if (!found) throw notFound();
        return { ...found } as unknown as T;
      },
      async createEntity(entity: Row) {
        const k = key(entity.partitionKey, entity.rowKey);
        if (store.has(k)) throw Object.assign(new Error("Entity already exists"), { statusCode: 409 });
        store.set(k, { ...entity, etag: String(++version) });
      },
      async upsertEntity(entity: Row, mode: "Merge" | "Replace" = "Merge") {
        const k = key(entity.partitionKey, entity.rowKey);
        const existing = store.get(k);
        // Same as Azure: a Merge upsert on a missing row CREATES it.
        store.set(k, { ...(mode === "Merge" && existing ? { ...existing, ...entity } : { ...entity }), etag: String(++version) });
      },
      // Same as Azure: 404 when the row is missing, 412 when the caller's ETag is stale.
      async updateEntity(entity: Row, mode: "Merge" | "Replace" = "Merge", options?: { etag?: string }) {
        const k = key(entity.partitionKey, entity.rowKey);
        const existing = store.get(k);
        if (!existing) throw notFound();
        if (options?.etag && options.etag !== existing.etag) throw Object.assign(new Error("Precondition failed"), { statusCode: 412 });
        store.set(k, { ...(mode === "Merge" ? { ...existing, ...entity } : { ...entity }), etag: String(++version) });
      },
      async deleteEntity(pk: string, rk: string) {
        if (!store.delete(key(pk, rk))) throw notFound();
      },
      async *listEntities<T extends object>(options?: { queryOptions?: { filter?: string } }): AsyncIterable<T> {
        const filter = options?.queryOptions?.filter ?? "";
        const pk = filter.match(/PartitionKey eq '([^']*)'/)?.[1];
        const id = filter.match(/id eq '([^']*)'/)?.[1];
        for (const row of [...store.values()]) {
          if (pk !== undefined && row.partitionKey !== pk) continue;
          if (id !== undefined && row.id !== id) continue;
          yield { ...row } as unknown as T;
        }
      }
    };
  }

  const provider: StorageProvider = {
    isConfigured: () => true,
    openTable: async (name) => table(name),
    openBlobContainer: async () => ({ uploadJson: async () => undefined, downloadJson: async () => undefined, deleteBlob: async () => undefined })
  };
  return { provider, tables };
}

/** Pauses the FIRST listing of plutoroommembers after it has taken its snapshot, so a test can interleave another request. */
function withMemberListGate(base: StorageProvider) {
  let armed = false;
  let reached!: () => void;
  let open!: () => void;
  const reachedPromise = new Promise<void>((resolve) => { reached = resolve; });
  const openPromise = new Promise<void>((resolve) => { open = resolve; });
  const provider: StorageProvider = {
    ...base,
    async openTable(name) {
      const inner = await base.openTable(name);
      if (!inner || name !== "plutoroommembers") return inner;
      return {
        ...inner,
        async *listEntities<T extends object>(options?: { queryOptions?: { filter?: string } }): AsyncIterable<T> {
          const snapshot: T[] = [];
          for await (const row of inner.listEntities<T>(options)) snapshot.push(row);
          if (armed) { armed = false; reached(); await openPromise; }
          for (const row of snapshot) yield row;
        }
      };
    }
  };
  return { provider, arm: () => { armed = true; }, reached: reachedPromise, open };
}

const alice = { userId: "user-alice", name: "Alice" };
const bob = { userId: "user-bob", name: "Bob" };

function message(id: string, from: { userId: string; name?: string }, createdAt: number): AppendMessageInput {
  return { id, role: "user", senderType: "user", senderId: from.userId, senderName: from.name, text: `hello ${id}`, includeWeb: false, sections: [], status: "complete", createdAt };
}

async function roomWithBob(provider: StorageProvider) {
  const store = createAzureStorageChatStore(provider, { now: () => 10_000 });
  const room = await store.createGroupRoom(alice, "Cardiology rounds", 1000);
  const invite = await store.createRoomInvite(alice.userId, room.id);
  await store.joinRoomByInvite(bob, invite!.code, 2000);
  return { store, room };
}

describe("group rooms: storage bugs", () => {
  it("1. deleting a group removes the user from it and a later message does not bring them back", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);

    await store.deleteConversation(bob.userId, room.id);
    await store.appendMessage(alice, room.id, message("m1", alice, 3000));

    const members = await store.listRoomMembers(alice.userId, room.id);
    expect(members?.map((member) => member.userId)).not.toContain(bob.userId);
    expect(await store.assertMember(bob.userId, room.id)).toBeUndefined();
  });

  it("2. a member removed while a message is being fanned out does not regain access", async () => {
    const gate = withMemberListGate(createProvider().provider);
    const { store, room } = await roomWithBob(gate.provider);

    gate.arm();
    const sending = store.appendMessage(alice, room.id, message("m1", alice, 3000));
    await gate.reached; // the fan-out has already read the member list, which still contains Bob
    await store.removeRoomMember(alice.userId, room.id, bob.userId);
    gate.open();
    await sending;

    expect(await store.assertMember(bob.userId, room.id)).toBeUndefined();
  });

  it("3. a deleted-then-reopened owner cannot turn a group into a direct chat", async () => {
    const { provider, tables } = createProvider();
    const { store, room } = await roomWithBob(provider);

    await store.deleteConversation(alice.userId, room.id); // Alice leaves; Bob keeps the room alive
    await store.ensureDirectConversation(alice, room.id, "Reopened", 5000).catch(() => undefined);

    const meta = tables.get("plutoconversations")?.get(`${room.id}::meta`);
    expect(meta?.type).toBe("group");
  });

  it("4. the bot lock outlives the 190 s request timeout", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);

    const first = await store.tryAcquireBotLock(room.id, undefined, 0);
    expect(first).toBeDefined();
    // 150 s later the first answer can still be streaming (the request allows 190 s), so nobody else may start one.
    expect(await store.tryAcquireBotLock(room.id, undefined, 150_000)).toBeUndefined();
  });

  it("5. retrying a message with the same id does not create a duplicate row", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);

    await store.appendMessage(alice, room.id, message("same-id-0001", alice, 3000));
    await store.appendMessage(alice, room.id, message("same-id-0001", alice, 3001));

    const page = await store.listMessages(alice.userId, room.id);
    expect(page?.messages.filter((item) => item.id === "same-id-0001")).toHaveLength(1);
  });

  it("6. simultaneous joins never exceed the 25 member limit", async () => {
    const { provider } = createProvider();
    const store = createAzureStorageChatStore(provider, { now: () => 10_000 });
    const room = await store.createGroupRoom(alice, "Big group", 1000);
    const invite = await store.createRoomInvite(alice.userId, room.id);

    await Promise.all(Array.from({ length: 40 }, (_, index) => store.joinRoomByInvite({ userId: `user-${index}`, name: `U${index}` }, invite!.code, 2000)));

    const members = await store.listRoomMembers(alice.userId, room.id);
    expect(members?.length).toBeLessThanOrEqual(25);
  });

  // Left as the author's call: today any member can mint invites. Switch to a real test if owner-only is wanted.
  it.todo("7. (design question) only the owner can mint invite links");

  it("11. when the owner leaves, the longest-standing member becomes owner and can still remove people", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);

    await store.removeRoomMember(alice.userId, room.id, alice.userId);

    const members = await store.listRoomMembers(bob.userId, room.id);
    expect(members?.find((member) => member.userId === bob.userId)?.role).toBe("owner");
    expect((await store.assertMember(bob.userId, room.id))?.memberCount).toBe(1);
  });

  it("12. the room and its messages are deleted once the last member leaves", async () => {
    const { provider, tables } = createProvider();
    const { store, room } = await roomWithBob(provider);
    await store.appendMessage(alice, room.id, message("m1", alice, 3000));

    await store.removeRoomMember(alice.userId, room.id, alice.userId);
    await store.deleteConversation(bob.userId, room.id);

    expect(tables.get("plutomessages")?.size ?? 0).toBe(0);
    expect(tables.get("plutoconversations")?.get(`${room.id}::meta`)).toBeUndefined();
  });

  it("13. an invite minted by a member who is no longer in the room is rejected with 410 for new users, while existing members still get alreadyMember", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);
    const bobsInvite = await store.createRoomInvite(bob.userId, room.id);
    expect(bobsInvite).toBeDefined();

    await store.removeRoomMember(alice.userId, room.id, bob.userId);
    const outsider = await store.joinRoomByInvite({ userId: "user-charlie", name: "Charlie" }, bobsInvite!.code, 5000);
    expect(outsider).toEqual({ error: "This invite link is no longer active.", status: 410 });

    const existingMember = await store.joinRoomByInvite(alice, bobsInvite!.code, 5000);
    expect("error" in existingMember).toBe(false);
    if (!("error" in existingMember)) expect(existingMember.alreadyMember).toBe(true);
  });

  it("14. concurrent joins by the same user do not permanently inflate memberCount", async () => {
    const { provider, tables } = createProvider();
    const { store, room } = await roomWithBob(provider);
    const invite = await store.createRoomInvite(alice.userId, room.id);
    const charlie = { userId: "user-charlie", name: "Charlie" };

    const results = await Promise.all([
      store.joinRoomByInvite(charlie, invite!.code, 5000),
      store.joinRoomByInvite(charlie, invite!.code, 5000)
    ]);
    expect(results.every((r) => !("error" in r))).toBe(true);
    const members = await store.listRoomMembers(alice.userId, room.id);
    expect(members).toHaveLength(3);
    const meta = tables.get("plutoconversations")?.get(`${room.id}::meta`);
    expect(meta?.memberCount).toBe(3);
  });
});

describe("group rooms: handler bugs", () => {
  beforeEach(() => { vi.stubEnv("ALLOWED_ORIGINS", "http://localhost:3201"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  const authHeaders = { origin: "http://localhost:3201", authorization: "Bearer valid-test-token", "content-type": "application/json" };
  const roomSummary = { id: "room-12345678", type: "group" as const, title: "Cardiology rounds", role: "member" as const, createdAt: 1, updatedAt: 1, memberCount: 2 };

  function build(store: Partial<ChatStore>) {
    const releaseSlot = vi.fn();
    const reserve = vi.fn(() => releaseSlot);
    const handlers = createHandlers({
      runChat: vi.fn(async () => undefined),
      reserveRequest: reserve,
      getConfig: () => ({ CHAT_ENABLED: "true", ENABLE_WEB_SEARCH: "true", GOOGLE_CLIENT_ID: "test-google-client-id" }),
      verifyAuth: async () => ({ sub: "google-user-123", email: "reader@example.com", name: "Reader" }),
      recordAnalytics: vi.fn(async () => undefined),
      recordFeedback: vi.fn(async () => undefined),
      chatStore: { isAvailable: () => true, ...store } as unknown as ChatStore
    });
    return { handlers, reserve, releaseSlot };
  }

  const roomRequest = (path: string, body: unknown) => new HttpRequest({
    url: `http://localhost:7071/api/rooms/room-12345678/${path}`,
    method: "POST",
    headers: authHeaders,
    params: { id: "room-12345678" },
    body: { string: JSON.stringify(body) }
  });

  it("8. a storage error while setting up @medeula releases the rate-limit slot and the bot lock", async () => {
    const releaseBotLock = vi.fn(async () => undefined);
    const { handlers, releaseSlot } = build({
      assertMember: vi.fn(async () => roomSummary),
      tryAcquireBotLock: vi.fn(async () => "lock-1"),
      listMessages: vi.fn(async () => { throw new Error("storage unavailable"); }),
      appendMessage: vi.fn(async () => { throw new Error("storage unavailable"); }),
      releaseBotLock
    });

    await handlers.roomAsk(roomRequest("ask", { question: "@medeula what is CPAP?", includeWeb: false })).catch(() => undefined);

    expect(releaseSlot).toHaveBeenCalled();
    expect(releaseBotLock).toHaveBeenCalledWith("room-12345678", "lock-1");
  });

  it("9. /api/chat refuses a conversationId that belongs to a group room", async () => {
    const appendMessage = vi.fn(async () => ({
      id: "m1",
      seq: "1",
      role: "user" as const,
      senderType: "user" as const,
      senderId: "u",
      text: "hi",
      includeWeb: false,
      sections: [],
      status: "complete" as const,
      createdAt: 1
    }));
    const { handlers } = build({
      ensureDirectConversation: vi.fn(async () => roomSummary),
      listMessages: vi.fn(async () => ({ messages: [] })),
      appendMessage
    });

    const response = await handlers.chat(new HttpRequest({
      url: "http://localhost:7071/api/chat",
      method: "POST",
      headers: authHeaders,
      body: { string: JSON.stringify({ question: "Sneak a bot answer into the group", conversationId: "room-12345678" }) }
    }));

    expect(response.status ?? 200).toBeGreaterThanOrEqual(400);
    expect(appendMessage).not.toHaveBeenCalled();
  });

  it("10. a reader cannot flood a room with messages", async () => {
    const { handlers } = build({
      assertMember: vi.fn(async () => roomSummary),
      appendMessage: vi.fn(async () => ({ id: "m1", seq: "1", role: "user" as const, senderType: "user" as const, senderId: "u", text: "hi", includeWeb: false, sections: [], status: "complete" as const, createdAt: 1 }))
    });

    const statuses: number[] = [];
    for (let index = 0; index < 60; index += 1) {
      const response = await handlers.roomMessages(roomRequest("messages", { text: `hello team ${index}`, includeWeb: false }));
      statuses.push(response.status ?? 200);
    }

    expect(statuses[0]).toBe(200);
    expect(statuses).toContain(429);
  });
});

describe("group rooms: removing and blocking members", () => {
  const carol = { userId: "user-carol", name: "Carol" };
  const blockedText = "The owner removed you from this study group. Ask the owner to unblock you.";

  it("15. a removed member cannot rejoin with the same invite link until the owner unblocks them", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);
    const invite = await store.createRoomInvite(alice.userId, room.id);

    expect(await store.removeRoomMember(alice.userId, room.id, bob.userId)).toEqual({ ok: true });
    expect(await store.assertMember(bob.userId, room.id)).toBeUndefined();
    expect(await store.joinRoomByInvite(bob, invite!.code, 5000)).toEqual({ error: blockedText, status: 403 });

    expect(await store.unblockRoomMember(alice.userId, room.id, bob.userId)).toEqual({ ok: true });
    const rejoined = await store.joinRoomByInvite(bob, invite!.code, 6000);
    expect("error" in rejoined).toBe(false);
    expect(await store.assertMember(bob.userId, room.id)).toBeDefined();
  });

  it("16. only the owner sees the removed list or unblocks anyone, and a refused attempt changes nothing", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);
    const invite = await store.createRoomInvite(alice.userId, room.id);
    await store.joinRoomByInvite(carol, invite!.code, 3000);
    await store.removeRoomMember(alice.userId, room.id, bob.userId);

    expect(await store.listRoomBlocks(alice.userId, room.id)).toEqual({
      ok: true,
      blocks: [{ userId: bob.userId, displayName: "Bob", blockedAt: expect.any(Number) }]
    });
    expect(await store.listRoomBlocks(carol.userId, room.id)).toEqual({ ok: false, error: "Only the group owner can see removed members.", status: 403 });
    expect(await store.unblockRoomMember(carol.userId, room.id, bob.userId)).toEqual({ ok: false, error: "Only the group owner can unblock members.", status: 403 });
    expect(await store.joinRoomByInvite(bob, invite!.code, 4000)).toMatchObject({ status: 403 });
  });

  it("17. removing someone who is not in the room is refused and writes no block", async () => {
    const { provider, tables } = createProvider();
    const { store, room } = await roomWithBob(provider);

    expect(await store.removeRoomMember(alice.userId, room.id, "user-nobody")).toEqual({ ok: false, error: "That person is not in this group.", status: 404 });
    expect(tables.get("plutoroomblocks")?.size ?? 0).toBe(0);
  });

  it("18. removal fails closed when the block table is unavailable, so the member keeps access", async () => {
    const { provider } = createProvider();
    const { room } = await roomWithBob(provider);
    const withoutBlocks: StorageProvider = {
      ...provider,
      openTable: async (name) => (name === "plutoroomblocks" ? undefined : provider.openTable(name))
    };
    const store = createAzureStorageChatStore(withoutBlocks, { now: () => 10_000 });

    expect(await store.removeRoomMember(alice.userId, room.id, bob.userId)).toEqual({ ok: false, error: "Cloud chat storage is not configured.", status: 503 });
    expect(await store.assertMember(bob.userId, room.id)).toBeDefined();
  });

  it("19. a member who leaves on their own is not blocked from rejoining", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);
    const invite = await store.createRoomInvite(alice.userId, room.id);

    expect(await store.removeRoomMember(bob.userId, room.id, bob.userId)).toEqual({ ok: true });
    const rejoined = await store.joinRoomByInvite(bob, invite!.code, 6000);
    expect("error" in rejoined).toBe(false);
  });

  it("20. the removed list is cleared when the room is deleted", async () => {
    const { provider, tables } = createProvider();
    const { store, room } = await roomWithBob(provider);
    await store.removeRoomMember(alice.userId, room.id, bob.userId);
    expect(tables.get("plutoroomblocks")?.size).toBe(1);

    await store.removeRoomMember(alice.userId, room.id, alice.userId);
    expect(tables.get("plutoroomblocks")?.size ?? 0).toBe(0);
  });
});

describe("group rooms: removing members over HTTP", () => {
  beforeEach(() => { vi.stubEnv("ALLOWED_ORIGINS", "http://localhost:3201"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  const authHeaders = { origin: "http://localhost:3201", authorization: "Bearer valid-test-token" };
  const roomId = "room-12345678";

  /** Records the order of realtime calls so tests can check that members hear about a removal before their sockets are cut. */
  function realtimeSpy(calls: string[]) {
    return {
      isEnabled: () => true,
      negotiateRoomClient: vi.fn(),
      publishRoomEvent: vi.fn(async (_roomId: string, event: { type: string }) => { calls.push(`publish:${event.type}`); return true; }),
      removeUserFromRoom: vi.fn(async () => { calls.push("unsubscribe"); return true; })
    } as unknown as RealtimeService;
  }

  function buildHandlers(store: Partial<ChatStore>, realtime: RealtimeService) {
    return createHandlers({
      runChat: vi.fn(async () => undefined),
      reserveRequest: vi.fn(() => vi.fn()),
      getConfig: () => ({ CHAT_ENABLED: "true", ENABLE_WEB_SEARCH: "true", GOOGLE_CLIENT_ID: "test-google-client-id" }),
      verifyAuth: async () => ({ sub: "google-user-123", email: "owner@example.com", name: "Owner" }),
      recordAnalytics: vi.fn(async () => undefined),
      recordFeedback: vi.fn(async () => undefined),
      chatStore: { isAvailable: () => true, ...store } as unknown as ChatStore,
      realtime
    });
  }

  const removeRequest = (memberId: string) => new HttpRequest({
    url: `http://localhost:7071/api/rooms/${roomId}/members/${memberId}`,
    method: "DELETE",
    headers: authHeaders,
    params: { id: roomId, memberId }
  });

  const blocksRequest = (method: "GET" | "DELETE", blockedId?: string) => new HttpRequest({
    url: `http://localhost:7071/api/rooms/${roomId}/blocks${blockedId ? `/${blockedId}` : ""}`,
    method,
    headers: authHeaders,
    params: blockedId ? { id: roomId, blockedId } : { id: roomId }
  });

  it("21. a removal is announced before the member's sockets are cut, so their open tab hears about it", async () => {
    const calls: string[] = [];
    const removeRoomMember = vi.fn(async () => ({ ok: true as const }));
    const handlers = buildHandlers({ removeRoomMember }, realtimeSpy(calls));

    const response = await handlers.roomMembers(removeRequest("user-bob-0001"));

    expect(response.status).toBe(200);
    expect(response.jsonBody).toEqual({ ok: true });
    expect(removeRoomMember).toHaveBeenCalledWith(expect.any(String), roomId, "user-bob-0001");
    expect(calls).toEqual(["publish:members.changed", "unsubscribe"]);
  });

  it("22. a refused removal announces nothing and leaves the member's sockets alone", async () => {
    const calls: string[] = [];
    const handlers = buildHandlers({
      removeRoomMember: vi.fn(async () => ({ ok: false as const, error: "That person is not in this group.", status: 404 }))
    }, realtimeSpy(calls));

    const response = await handlers.roomMembers(removeRequest("user-bob-0001"));

    expect(response.status).toBe(404);
    expect(response.jsonBody).toEqual({ error: "That person is not in this group." });
    expect(calls).toEqual([]);
  });

  it("23. a malformed member ID is rejected before the store is touched", async () => {
    const removeRoomMember = vi.fn(async () => ({ ok: true as const }));
    const handlers = buildHandlers({ removeRoomMember }, realtimeSpy([]));

    const response = await handlers.roomMembers(removeRequest("bad.id!"));

    expect(response.status).toBe(400);
    expect(removeRoomMember).not.toHaveBeenCalled();
  });

  it("24. the removed list is shown to the owner and refused to everyone else", async () => {
    const owner = buildHandlers({
      listRoomBlocks: vi.fn(async () => ({ ok: true as const, blocks: [{ userId: "user-bob-0001", displayName: "Bob", blockedAt: 5 }] }))
    }, realtimeSpy([]));
    const ownerResponse = await owner.roomBlocks(blocksRequest("GET"));
    expect(ownerResponse.status).toBe(200);
    expect(ownerResponse.jsonBody).toEqual({ blocks: [{ userId: "user-bob-0001", displayName: "Bob", blockedAt: 5 }] });

    const member = buildHandlers({
      listRoomBlocks: vi.fn(async () => ({ ok: false as const, error: "Only the group owner can see removed members.", status: 403 }))
    }, realtimeSpy([]));
    const memberResponse = await member.roomBlocks(blocksRequest("GET"));
    expect(memberResponse.status).toBe(403);
  });

  it("25. unblocking checks the ID before the store is called", async () => {
    const unblockRoomMember = vi.fn(async () => ({ ok: true as const }));
    const handlers = buildHandlers({ unblockRoomMember }, realtimeSpy([]));

    expect((await handlers.roomBlocks(blocksRequest("DELETE"))).status).toBe(400);
    expect((await handlers.roomBlocks(blocksRequest("DELETE", "bad.id!"))).status).toBe(400);
    expect(unblockRoomMember).not.toHaveBeenCalled();

    const response = await handlers.roomBlocks(blocksRequest("DELETE", "user-bob-0001"));
    expect(response.status).toBe(200);
    expect(unblockRoomMember).toHaveBeenCalledWith(expect.any(String), roomId, "user-bob-0001");
  });
});

describe("group rooms: @mentions in storage", () => {
  it("26. a message keeps the members it mentions, and older messages have none", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);

    await store.appendMessage(alice, room.id, message("m1", alice, 3000));
    const sent = await store.appendMessage(alice, room.id, { ...message("m2", alice, 3001), mentions: [bob.userId] });
    expect(sent.mentions).toEqual([bob.userId]);

    const page = await store.listMessages(alice.userId, room.id);
    expect(page?.messages.find((item) => item.id === "m1")?.mentions).toBeUndefined();
    expect(page?.messages.find((item) => item.id === "m2")?.mentions).toEqual([bob.userId]);
  });
});

describe("group rooms: calculators every member sees", () => {
  it("a calculator opened in the group is stored, edited by a member and read back by others", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);
    const sent = await store.appendMessage(alice, room.id, { ...message("c1", alice, 4000), calc: { toolId: "maintenance-fluids", state: {}, result: null, updatedBy: alice.userId } });
    const updated = await store.updateRoomCalc(room.id, sent.seq, "c1", { state: { w: "18" }, result: "56 mL/h", updatedBy: bob.userId });
    expect(updated?.calc).toMatchObject({ toolId: "maintenance-fluids", state: { w: "18" }, result: "56 mL/h", updatedBy: bob.userId });
    const page = await store.listMessages(alice.userId, room.id);
    expect(page?.messages.find((item) => item.id === "c1")?.calc?.state).toEqual({ w: "18" });
  });

  it("refuses to edit a message that is not a calculator, or with the wrong id", async () => {
    const { provider } = createProvider();
    const { store, room } = await roomWithBob(provider);
    const plain = await store.appendMessage(alice, room.id, message("p1", alice, 4100));
    expect(await store.updateRoomCalc(room.id, plain.seq, "p1", { state: {}, result: null })).toBeNull();
    const calc = await store.appendMessage(alice, room.id, { ...message("c2", alice, 4200), calc: { toolId: "apgar", state: {}, result: null } });
    expect(await store.updateRoomCalc(room.id, calc.seq, "other-id", { state: {}, result: null })).toBeNull();
  });
});

describe("group rooms: @mentions over HTTP", () => {
  beforeEach(() => { vi.stubEnv("ALLOWED_ORIGINS", "http://localhost:3201"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  const authHeaders = { origin: "http://localhost:3201", authorization: "Bearer valid-test-token", "content-type": "application/json" };
  const roomSummary = { id: "room-12345678", type: "group" as const, title: "Cardiology rounds", role: "member" as const, createdAt: 1, updatedAt: 1, memberCount: 2 };
  const roster = [
    { userId: "user-owner-0001", displayName: "Biswa", role: "owner" as const, joinedAt: 1 },
    { userId: "user-priya-0001", displayName: "Priya", role: "member" as const, joinedAt: 2 }
  ];

  // The send limiter is module-level state shared by the whole file. Its own test covers it, so these tests allow every send.
  function build(store: Partial<ChatStore>) {
    return createHandlers({
      runChat: vi.fn(async () => undefined),
      reserveRequest: vi.fn(() => vi.fn()),
      getConfig: () => ({ CHAT_ENABLED: "true", ENABLE_WEB_SEARCH: "true", GOOGLE_CLIENT_ID: "test-google-client-id" }),
      verifyAuth: async () => ({ sub: "google-user-123", email: "reader@example.com", name: "Reader" }),
      recordAnalytics: vi.fn(async () => undefined),
      recordFeedback: vi.fn(async () => undefined),
      allowRoomMessage: () => true,
      chatStore: { isAvailable: () => true, ...store } as unknown as ChatStore
    });
  }

  const postMessage = (body: unknown) => new HttpRequest({
    url: "http://localhost:7071/api/rooms/room-12345678/messages",
    method: "POST",
    headers: authHeaders,
    params: { id: "room-12345678" },
    body: { string: JSON.stringify(body) }
  });

  /** Stores the message as given, the way the real store does, so the handler's reply can be checked. */
  const storeAsGiven = () => vi.fn(async (_user: unknown, _roomId: string, input: AppendMessageInput) => ({ ...input, seq: "1", createdAt: input.createdAt ?? 1 }));

  it("27. a member can be mentioned, and the ID is stored with the message", async () => {
    const appendMessage = storeAsGiven();
    const handlers = build({ assertMember: vi.fn(async () => roomSummary), listRoomMembers: vi.fn(async () => roster), appendMessage });

    const response = await handlers.roomMessages(postMessage({ text: "@Priya see page 12", includeWeb: false, mentions: ["user-priya-0001"] }));

    expect(response.status).toBe(200);
    expect(appendMessage.mock.calls[0]?.[2].mentions).toEqual(["user-priya-0001"]);
    expect((response.jsonBody as { message: { mentions?: string[] } }).message.mentions).toEqual(["user-priya-0001"]);
  });

  it("28. a removed member's ID is refused, and nothing is stored", async () => {
    const appendMessage = storeAsGiven();
    const handlers = build({ assertMember: vi.fn(async () => roomSummary), listRoomMembers: vi.fn(async () => roster), appendMessage });

    const response = await handlers.roomMessages(postMessage({ text: "@Bob are you there", includeWeb: false, mentions: ["user-bob-0001"] }));

    expect(response.status).toBe(400);
    expect(response.jsonBody).toEqual({ error: "Only current members of this group can be mentioned." });
    expect(appendMessage).not.toHaveBeenCalled();
  });

  it("29. a repeated ID is stored once, and a message without mentions skips the roster check", async () => {
    const appendMessage = storeAsGiven();
    const listRoomMembers = vi.fn(async () => roster);
    const handlers = build({ assertMember: vi.fn(async () => roomSummary), listRoomMembers, appendMessage });

    await handlers.roomMessages(postMessage({ text: "@Priya @Priya", includeWeb: false, mentions: ["user-priya-0001", "user-priya-0001"] }));
    expect(appendMessage.mock.calls[0]?.[2].mentions).toEqual(["user-priya-0001"]);

    await handlers.roomMessages(postMessage({ text: "no names here", includeWeb: false }));
    expect(appendMessage.mock.calls[1]?.[2].mentions).toBeUndefined();
    expect(listRoomMembers).toHaveBeenCalledTimes(1);
  });

  it("30. more than 25 mentions are refused before the roster is read", async () => {
    const appendMessage = storeAsGiven();
    const listRoomMembers = vi.fn(async () => roster);
    const handlers = build({ assertMember: vi.fn(async () => roomSummary), listRoomMembers, appendMessage });
    const mentions = Array.from({ length: 26 }, (_, index) => `user-member-${String(index).padStart(4, "0")}`);

    const response = await handlers.roomMessages(postMessage({ text: "@everyone", includeWeb: false, mentions }));

    expect(response.status).toBe(400);
    expect(listRoomMembers).not.toHaveBeenCalled();
    expect(appendMessage).not.toHaveBeenCalled();
  });
});
