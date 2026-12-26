import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { caseFixture, caseOwner } from "./fixtures/cases";
import { caseReferenceRemover, caseReferenceWriter, documentConversationPreparer } from "../apps/api/src/server/case-chat";
import { createRealtimeService } from "../apps/api/src/server/realtime";
import { requestHistory, restoreHistory, historySchema } from "../apps/frontend/web/src/lib/history";
import { toLocalMessage } from "../apps/frontend/web/src/lib/chats-api";
import {
  createAzureStorageChatStore,
  DEFAULT_CHAT_TTL_DAYS,
  DEFAULT_CHAT_TTL_MS,
  ForbiddenConversationError,
  type BlobContainerLike,
  type StorageProvider,
  type TableLike
} from "@api/server/chat-store";

type Row = { partitionKey: string; rowKey: string } & Record<string, unknown>;

function createInMemoryStorageProvider() {
  const tables = new Map<string, Map<string, Row>>();
  const blobs = new Map<string, string>();
  let version = 0;

  function getTable(name: string): TableLike {
    let rows = tables.get(name);
    if (!rows) {
      rows = new Map();
      tables.set(name, rows);
    }
    const store = rows;
    const key = (pk: string, rk: string) => `${pk}::${rk}`;
    const failure = (statusCode: number) => Object.assign(new Error(`Storage ${statusCode}`), { statusCode });
    const save = (entity: Row, mode: "Merge" | "Replace" = "Merge") => {
      const k = key(entity.partitionKey, entity.rowKey), existing = store.get(k);
      store.set(k, { ...(mode === "Merge" ? existing : {}), ...entity, etag: String(++version) });
    };
    return {
      async createEntity(entity) {
        if (store.has(key(entity.partitionKey, entity.rowKey))) throw failure(409);
        save(entity, "Replace");
      },
      async updateEntity(entity, mode, options) {
        const row = store.get(key(entity.partitionKey, entity.rowKey));
        if (!row) throw failure(404);
        if (options?.etag && options.etag !== "*" && options.etag !== row.etag) throw failure(412);
        save(entity, mode);
      },
      async submitTransaction(actions) {
        for (const action of actions) {
          if (action[0] === "update") {
            const row = store.get(key(action[1].partitionKey, action[1].rowKey));
            if (!row) throw failure(404);
            if (action[3]?.etag && action[3].etag !== row.etag) throw failure(412);
          } else if (action[0] !== "upsert") throw new Error("Unsupported test transaction action");
        }
        for (const action of actions) {
          if (action[0] === "update" || action[0] === "upsert") save(action[1], action[2]);
        }
      },
      async getEntity<T extends object>(partitionKey: string, rowKey: string): Promise<T> {
        const found = store.get(key(partitionKey, rowKey));
        if (!found) {
          const error = new Error("Not found") as Error & { statusCode?: number };
          error.statusCode = 404;
          throw error;
        }
        return { ...found } as unknown as T;
      },
      async upsertEntity(entity: Row, mode: "Merge" | "Replace" = "Merge") {
        save(entity, mode);
      },
      async deleteEntity(partitionKey: string, rowKey: string) {
        const k = key(partitionKey, rowKey);
        if (!store.has(k)) {
          const error = new Error("Not found") as Error & { statusCode?: number };
          error.statusCode = 404;
          throw error;
        }
        store.delete(k);
      },
      async *listEntities<T extends object>(options?: { queryOptions?: { filter?: string } }): AsyncIterable<T> {
        const filter = options?.queryOptions?.filter ?? "";
        const pkMatch = filter.match(/PartitionKey eq '([^']*)'/);
        const idMatch = filter.match(/id eq '([^']*)'/);
        const ltMatch = filter.match(/RowKey lt '([^']*)'/);
        const gtMatch = filter.match(/RowKey gt '([^']*)'/);
        for (const row of store.values()) {
          if (pkMatch && row.partitionKey !== pkMatch[1]) continue;
          if (idMatch && row.id !== idMatch[1]) continue;
          if (ltMatch && !(row.rowKey < ltMatch[1])) continue;
          if (gtMatch && !(row.rowKey > gtMatch[1])) continue;
          yield { ...row } as unknown as T;
        }
      }
    };
  }

  const blobContainer: BlobContainerLike = {
    async uploadJson(name: string, payload: string) {
      blobs.set(name, payload);
    },
    async downloadJson(name: string) {
      return blobs.get(name);
    },
    async deleteBlob(name: string) {
      blobs.delete(name);
    }
  };

  const provider: StorageProvider = {
    isConfigured: () => true,
    openTable: async (name) => getTable(name),
    openBlobContainer: async () => blobContainer
  };

  return { provider, tables, blobs };
}

describe("AzureStorageChatStore", () => {
  it("anchors document answers only in private chats and keeps their text and question outside ordinary history", async () => {
    const { provider } = createInMemoryStorageProvider(), chats = createAzureStorageChatStore(provider);
    const prepare = documentConversationPreparer(chats), conversationId = randomUUID();
    await prepare(caseOwner, conversationId);
    const group = await chats.createGroupRoom({ userId: caseOwner.id }, "Synthetic group");
    await expect(prepare(caseOwner, group.id)).rejects.toThrow("private chats only");
    await expect(prepare({ id: "another-user", reviewer: false }, conversationId)).rejects.toThrow();
    const f = caseFixture(), id = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId, question: "Private document question canary", includeWeb: true });
    const write = caseReferenceWriter(chats, createRealtimeService(() => undefined));
    await write(f.store, id, caseOwner, conversationId, id);
    await expect(write(f.store, id, caseOwner, group.id, randomUUID())).rejects.toThrow("cannot be published to a group");
    const messages = (await chats.listMessages(caseOwner.id, conversationId))!.messages;
    expect(messages[0].caseReference).toEqual({ id, extractedTextOnly: true });
    expect(messages[0].includeWeb).toBe(true);
    expect(JSON.stringify(messages)).not.toContain("canary");
    expect(requestHistory(messages.map(toLocalMessage))).toEqual([]);
  });
  it.each(["deletion", "expiry"])("removes case cards on %s without deleting other messages or cases", async (operation) => {
    const { provider } = createInMemoryStorageProvider(), chats = createAzureStorageChatStore(provider);
    const realtime = createRealtimeService(() => undefined);
    const f = caseFixture({}, caseReferenceRemover(chats, realtime));
    const id = await f.create(), otherId = await f.create(), conversationId = randomUUID();
    await chats.ensureDirectConversation({ userId: caseOwner.id }, conversationId, "Study");
    const write = caseReferenceWriter(chats, realtime);
    await chats.appendMessage({ userId: caseOwner.id }, conversationId, {
      id: randomUUID(), role: "user", senderType: "user", senderId: caseOwner.id,
      text: "Ordinary study message", includeWeb: false, sections: [], status: "complete"
    });
    await write(f.store, id, caseOwner, conversationId, randomUUID());
    await write(f.store, otherId, caseOwner, conversationId, randomUUID());
    if (operation === "deletion") await f.store.remove(id, caseOwner);
    else {
      await f.store.mutate(id, (record) => { record.expiresAt = f.store.now() - 1; });
      await f.service.maintenance();
    }
    const saved = await chats.listMessages(caseOwner.id, conversationId);
    expect(saved!.messages).toHaveLength(2);
    expect(saved!.messages.some((message) => message.caseReference?.id === otherId)).toBe(true);
    expect(saved!.deletedCaseIds).toContain(id);
    expect((await f.backend.get(id))!.record.cardConversationIds).toBeUndefined();
    await chats.deleteConversation(caseOwner.id, conversationId);
    await expect(chats.appendMessage({ userId: caseOwner.id }, conversationId, {
      id: randomUUID(), role: "user", senderType: "system", senderId: caseOwner.id,
      text: "Delayed card", caseReference: { id }, includeWeb: false, sections: [], status: "complete"
    })).rejects.toThrow("deleted");
  });
  it("atomically rejects a card writer that races case deletion", async () => {
    const { provider } = createInMemoryStorageProvider(), chats = createAzureStorageChatStore(provider);
    const realtime = createRealtimeService(() => undefined);
    const f = caseFixture({}, caseReferenceRemover(chats, realtime));
    const id = await f.create(), conversationId = randomUUID();
    await chats.ensureDirectConversation({ userId: caseOwner.id }, conversationId, "Study");
    const table = (await provider.openTable("plutomessages"))!;
    const submit = table.submitTransaction!.bind(table);
    table.submitTransaction = async (actions) => {
      await f.store.remove(id, caseOwner);
      return submit(actions);
    };
    // The provider returns a new facade over the same backing rows for each open.
    const open = provider.openTable;
    provider.openTable = async (name) => name === "plutomessages" ? table : open(name);
    await expect(caseReferenceWriter(chats, realtime)(f.store, id, caseOwner, conversationId, randomUUID())).rejects.toThrow("412");
    expect((await chats.listMessages(caseOwner.id, conversationId))!.messages).toEqual([]);
    expect((await f.backend.get(id))!.record.purged).toBe(true);
  });
  it("retains a failed card-deletion task and retries it during maintenance", async () => {
    const { provider } = createInMemoryStorageProvider(), chats = createAzureStorageChatStore(provider);
    const realtime = createRealtimeService(() => undefined), remove = caseReferenceRemover(chats, realtime);
    let unavailable = true;
    const f = caseFixture({}, async (...args) => {
      if (unavailable) throw new Error("Chat storage unavailable");
      await remove(...args);
    });
    const id = await f.create(), conversationId = randomUUID();
    await chats.ensureDirectConversation({ userId: caseOwner.id }, conversationId, "Study");
    await caseReferenceWriter(chats, realtime)(f.store, id, caseOwner, conversationId, randomUUID());
    await expect(f.store.remove(id, caseOwner)).rejects.toThrow("Chat storage unavailable");
    expect((await f.backend.get(id))!.record.cardConversationIds).toContain(conversationId);
    expect(f.backend.blobs.size).toBe(0);
    unavailable = false;
    await f.service.maintenance();
    expect((await chats.listMessages(caseOwner.id, conversationId))!.messages).toEqual([]);
    expect((await f.backend.get(id))!.record.purged).toBe(true);
  });
  it.each(["message", "feedback"])("blocks a stale %s update from restoring a deleted card", async (operation) => {
    const { provider } = createInMemoryStorageProvider(), chats = createAzureStorageChatStore(provider);
    const realtime = createRealtimeService(() => undefined), f = caseFixture({}, caseReferenceRemover(chats, realtime));
    const id = await f.create(), conversationId = randomUUID(), messageId = randomUUID();
    await chats.ensureDirectConversation({ userId: caseOwner.id }, conversationId, "Study");
    await caseReferenceWriter(chats, realtime)(f.store, id, caseOwner, conversationId, messageId);
    const card = (await chats.listMessages(caseOwner.id, conversationId))!.messages[0];
    const table = (await provider.openTable("plutomessages"))!, submit = table.submitTransaction!.bind(table);
    table.submitTransaction = async (actions) => {
      await f.store.remove(id, caseOwner);
      return submit(actions);
    };
    const open = provider.openTable;
    provider.openTable = async (name) => name === "plutomessages" ? table : open(name);
    const update = operation === "message"
      ? chats.updateMessage(conversationId, card.seq, { status: "complete" })
      : chats.updateFeedback(caseOwner.id, conversationId, messageId, "helpful");
    await expect(update).rejects.toThrow("412");
    expect((await chats.listMessages(caseOwner.id, conversationId))!.messages).toEqual([]);
  });
  it("persists only neutral case references and excludes them from ordinary model context", async () => {
    const { provider } = createInMemoryStorageProvider();
    const chats = createAzureStorageChatStore(provider);
    const f = caseFixture(), caseId = await f.create(), conversationId = randomUUID();
    await chats.ensureDirectConversation({ userId: caseOwner.id }, conversationId, "Study");
    const write = caseReferenceWriter(chats, createRealtimeService(() => undefined));
    await write(f.store, caseId, caseOwner, conversationId, randomUUID());
    const saved = await chats.listMessages(caseOwner.id, conversationId);
    expect(saved!.messages).toHaveLength(1);
    const local = toLocalMessage(saved!.messages[0]);
    expect(local.caseReference).toEqual({ id: caseId });
    expect(JSON.stringify(local)).not.toContain("synthetic image");
    expect(requestHistory([local])).toEqual([]);
    const restored = restoreHistory(JSON.stringify(historySchema.parse({ version: 1, conversations: [{ id: conversationId, title: "Study", updatedAt: Date.now(), messages: [local] }] })));
    expect(restored[0].messages[0].caseReference?.id).toBe(caseId);
    const group = await chats.createGroupRoom({ userId: caseOwner.id }, "Group");
    await expect(write(f.store, caseId, caseOwner, group.id, randomUUID())).rejects.toThrow("sharing grant");
  });
  it("persists direct conversations, appends messages in order, and enforces ownership", async () => {
    const { provider } = createInMemoryStorageProvider();
    const store = createAzureStorageChatStore(provider, { now: () => 20_000 });
    const alice = { userId: "user-alice", name: "Dr. Alice" };
    const bob = { userId: "user-bob", name: "Dr. Bob" };

    await store.ensureDirectConversation(alice, "conv-12345678", "Headache differential", 1000);
    await store.appendMessage(alice, "conv-12345678", {
      id: "msg-user-1",
      role: "user",
      senderType: "user",
      senderId: alice.userId,
      senderName: alice.name,
      text: "What causes thunderclap headache?",
      includeWeb: true,
      sections: [],
      status: "complete",
      createdAt: 1001
    });
    await store.appendMessage(alice, "conv-12345678", {
      id: "msg-ai-1",
      role: "assistant",
      senderType: "assistant",
      senderId: "medeula",
      senderName: "Medeula",
      text: "",
      includeWeb: true,
      sections: [{ kind: "books", text: "Subarachnoid hemorrhage must be ruled out first.", sources: [], status: "complete" }],
      status: "complete",
      createdAt: 1002
    });

    const list = await store.listConversations(alice.userId);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "conv-12345678", type: "direct", title: "Headache differential" });

    const page = await store.listMessages(alice.userId, "conv-12345678");
    expect(page?.messages.map((m) => m.id)).toEqual(["msg-user-1", "msg-ai-1"]);

    // Bob cannot access or hijack Alice's conversation
    expect(await store.listMessages(bob.userId, "conv-12345678")).toBeUndefined();
    await expect(store.ensureDirectConversation(bob, "conv-12345678", "Hijack")).rejects.toThrow(
      ForbiddenConversationError
    );
  });

  it("overflows large payloads (>30KB) to Blob Storage and cleans up blobs on delete", async () => {
    const { provider, blobs } = createInMemoryStorageProvider();
    const store = createAzureStorageChatStore(provider, { now: () => 20_000 });
    const alice = { userId: "user-alice", name: "Dr. Alice" };
    const largeText = "A".repeat(45_000);

    await store.ensureDirectConversation(alice, "conv-blob-001", "Large answer", 2000);
    await store.appendMessage(alice, "conv-blob-001", {
      id: "msg-big-1",
      role: "assistant",
      senderType: "assistant",
      senderId: "medeula",
      senderName: "Medeula",
      text: "",
      includeWeb: false,
      sections: [{ kind: "books", text: largeText, sources: [], status: "complete" }],
      status: "complete",
      createdAt: 2001
    });

    expect(blobs.size).toBe(1);
    const page = await store.listMessages(alice.userId, "conv-blob-001");
    expect(page?.messages[0]?.sections[0]?.text).toBe(largeText);

    const deleted = await store.deleteConversation(alice.userId, "conv-blob-001");
    expect(deleted).toBe(true);
    expect(blobs.size).toBe(0);
    expect(await store.listConversations(alice.userId)).toHaveLength(0);
  });

  it("supports cursor pagination (after/before), rename, feedback updates, and idempotent import", async () => {
    const { provider } = createInMemoryStorageProvider();
    const store = createAzureStorageChatStore(provider, { now: () => 20_000 });
    const alice = { userId: "user-alice", name: "Dr. Alice" };

    const firstImport = await store.importConversations(alice, [
      {
        id: "conv-import-1",
        title: "Imported chat",
        updatedAt: 5000,
        messages: [
          { id: "m1", role: "user", text: "Q1", includeWeb: false, sections: [], status: "complete" },
          { id: "m2", role: "assistant", text: "", includeWeb: false, sections: [{ kind: "books", text: "A1", sources: [], status: "complete" }], status: "complete" },
          { id: "m3", role: "user", text: "Q2", includeWeb: true, sections: [], status: "complete" }
        ]
      }
    ]);
    expect(firstImport.imported).toBe(1);

    // Re-importing the same conversation skips it
    const secondImport = await store.importConversations(alice, [
      {
        id: "conv-import-1",
        title: "Imported chat",
        updatedAt: 5000,
        messages: [{ id: "m1", role: "user", text: "Q1", includeWeb: false, sections: [], status: "complete" }]
      }
    ]);
    expect(secondImport.imported).toBe(0);

    const all = await store.listMessages(alice.userId, "conv-import-1");
    expect(all?.messages).toHaveLength(3);

    const afterFirst = await store.listMessages(alice.userId, "conv-import-1", { after: all!.messages[0].seq, limit: 10 });
    expect(afterFirst?.messages.map((m) => m.id)).toEqual(["m2", "m3"]);

    const updatedFeedback = await store.updateFeedback(alice.userId, "conv-import-1", "m2", "helpful");
    expect(updatedFeedback).toBe(true);
    const reloaded = await store.listMessages(alice.userId, "conv-import-1");
    expect(reloaded?.messages[1]?.feedback).toBe("helpful");

    const renamed = await store.renameConversation(alice.userId, "conv-import-1", "Renamed chat");
    expect(renamed?.title).toBe("Renamed chat");
  });

  it("supports group rooms, hashed invites, member management, preview fan-out, and bot locking", async () => {
    const { provider } = createInMemoryStorageProvider();
    const store = createAzureStorageChatStore(provider, { now: () => 20_000 });
    const alice = { userId: "user-alice", name: "Dr. Alice" };
    const bob = { userId: "user-bob", name: "Dr. Bob" };

    const room = await store.createGroupRoom(alice, "Pulmonary Case Review", 10_000);
    expect(room).toMatchObject({ type: "group", role: "owner", memberCount: 1, title: "Pulmonary Case Review" });

    const invite = await store.createRoomInvite(alice.userId, room.id, 60_000);
    expect(invite?.code).toBeTruthy();

    // Invalid code rejected
    const badJoin = await store.joinRoomByInvite(bob, "invalid-invite-code", 10_500);
    expect("error" in badJoin && badJoin.status).toBe(404);

    // Bob joins with valid code
    const joined = await store.joinRoomByInvite(bob, invite!.code, 10_500);
    expect("conversation" in joined && joined.alreadyMember).toBe(false);
    expect("conversation" in joined && joined.conversation.memberCount).toBe(2);

    const members = await store.listRoomMembers(bob.userId, room.id);
    expect(members?.map((m) => m.displayName)).toEqual(["Dr. Alice", "Dr. Bob"]);

    // Appending a message updates preview for both members
    await store.appendMessage(bob, room.id, {
      id: "grp-msg-1",
      role: "user",
      senderType: "user",
      senderId: bob.userId,
      senderName: bob.name,
      text: "@medeula what is first-line OSA therapy?",
      includeWeb: true,
      sections: [],
      status: "complete",
      createdAt: 11_000
    });
    const aliceList = await store.listConversations(alice.userId);
    expect(aliceList[0]?.lastPreview).toContain("@medeula");

    // Bot lock blocks concurrent acquisition until released
    const lock1 = await store.tryAcquireBotLock(room.id, 60_000, 12_000);
    expect(lock1).toBeTruthy();
    const lock2 = await store.tryAcquireBotLock(room.id, 60_000, 12_500);
    expect(lock2).toBeUndefined();
    await store.releaseBotLock(room.id, lock1!);
    const lock3 = await store.tryAcquireBotLock(room.id, 60_000, 13_000);
    expect(lock3).toBeTruthy();

    // Non-owner cannot remove owner; self-leave works
    const forbiddenRemove = await store.removeRoomMember(bob.userId, room.id, alice.userId);
    expect(forbiddenRemove.ok).toBe(false);
    const selfLeave = await store.removeRoomMember(bob.userId, room.id, bob.userId);
    expect(selfLeave.ok).toBe(true);
    expect(await store.listRoomMembers(alice.userId, room.id)).toHaveLength(1);
  });

  it("enforces a 15-day TTL on conversations, messages, blobs, imports, and scheduled purge", async () => {
    expect(DEFAULT_CHAT_TTL_DAYS).toBe(15);
    expect(DEFAULT_CHAT_TTL_MS).toBe(15 * 24 * 60 * 60 * 1000);

    const DAY = 24 * 60 * 60 * 1000;
    let clock = 1_700_000_000_000;
    const { provider, tables, blobs } = createInMemoryStorageProvider();
    const store = createAzureStorageChatStore(provider, { now: () => clock });
    const alice = { userId: "user-alice", name: "Dr. Alice" };
    const bob = { userId: "user-bob", name: "Dr. Bob" };

    // Create a direct chat with a large blob payload at day 0
    await store.ensureDirectConversation(alice, "conv-old", "Old direct chat", clock);
    await store.appendMessage(alice, "conv-old", {
      id: "old-blob-msg",
      role: "assistant",
      senderType: "assistant",
      senderId: "medeula",
      senderName: "Medeula",
      text: "",
      includeWeb: false,
      sections: [{ kind: "books", text: "X".repeat(40_000), sources: [], status: "complete" }],
      status: "complete",
      createdAt: clock
    });

    // Create an active direct chat at day 0 and add a fresh message at day 10
    await store.ensureDirectConversation(alice, "conv-active", "Active chat", clock);
    await store.appendMessage(alice, "conv-active", {
      id: "msg-day-0",
      role: "user",
      senderType: "user",
      senderId: alice.userId,
      text: "Day 0 message",
      includeWeb: false,
      sections: [],
      status: "complete",
      createdAt: clock
    });

    // Create a group room at day 0 that Bob joins
    const room = await store.createGroupRoom(alice, "Old study group", clock);
    const invite = await store.createRoomInvite(alice.userId, room.id, 7 * DAY);
    await store.joinRoomByInvite(bob, invite!.code, clock + 1000);

    // Advance to day 10 and post a fresh message in conv-active
    clock += 10 * DAY;
    await store.appendMessage(alice, "conv-active", {
      id: "msg-day-10",
      role: "user",
      senderType: "user",
      senderId: alice.userId,
      text: "Day 10 message",
      includeWeb: false,
      sections: [],
      status: "complete",
      createdAt: clock
    });

    // At day 15 exactly (not yet > 15 days), all 3 conversations are still present
    clock += 5 * DAY;
    expect(await store.listConversations(alice.userId)).toHaveLength(3);

    // Advance 1 minute past day 15: conv-old and Old study group expire, conv-active stays
    clock += 60_000;
    expect(blobs.size).toBe(1);

    // Import skips conversations older than 15 days
    const importRes = await store.importConversations(alice, [
      {
        id: "conv-stale-import",
        title: "Stale local chat",
        updatedAt: clock - 16 * DAY,
        messages: [{ id: "m-stale", role: "user", text: "old", includeWeb: false, sections: [], status: "complete" }]
      }
    ]);
    expect(importRes.imported).toBe(0);

    // listConversations filters out expired conversations and lazily purges conv-old + its blob
    const listed = await store.listConversations(alice.userId);
    expect(listed.map((c) => c.id)).toEqual(["conv-active"]);
    expect(blobs.size).toBe(0);
    expect(await store.assertMember(alice.userId, "conv-old")).toBeUndefined();
    expect(await store.assertMember(bob.userId, room.id)).toBeUndefined();

    // Inside conv-active, the day-0 message (>15 days old) is filtered out and lazily deleted, while day-10 stays
    const activePage = await store.listMessages(alice.userId, "conv-active");
    expect(activePage?.messages.map((m) => m.id)).toEqual(["msg-day-10"]);

    // Create another expired conversation + invite without reading them, then run scheduled purgeExpired
    const staleTime = clock - 20 * DAY;
    await store.ensureDirectConversation(bob, "conv-unvisited", "Unvisited old chat", staleTime);
    await store.appendMessage(bob, "conv-unvisited", {
      id: "unvisited-msg",
      role: "user",
      senderType: "user",
      senderId: bob.userId,
      text: "Never read again",
      includeWeb: false,
      sections: [],
      status: "complete",
      createdAt: staleTime
    });

    const purged = await store.purgeExpired(clock);
    expect(purged.conversationsPurged).toBe(1);
    expect(purged.invitesPurged).toBe(1);
    expect(tables.get("plutoconversations")?.has("conv-unvisited::meta")).toBe(false);
    expect(tables.get("plutouserconversations")?.has("user-bob::conv-unvisited")).toBe(false);
    // conv-active and its day-10 message remain intact
    expect(tables.get("plutoconversations")?.has("conv-active::meta")).toBe(true);
    const stillActive = await store.listMessages(alice.userId, "conv-active");
    expect(stillActive?.messages.map((m) => m.id)).toEqual(["msg-day-10"]);
  });
});
