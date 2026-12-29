import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApi } from "@pluto/shared/api";
import type { CloudMessage } from "@pluto/shared/contract";
import { createConversationStore } from "../src/conversations/store";
import { createGroupsRuntime } from "../src/groups/create-runtime";

const cleared = new Set<() => void>();
const onUserStoreCleared = (listener: () => void) => void cleared.add(listener);
const user = new Map<string, string>();
const device = new Map<string, string>();
const copied: string[] = [];
let nextId = 0;
const storageOf = (entries: Map<string, string>) => ({
  get: (key: string) => entries.get(key) ?? null,
  set: (key: string, value: string) => { entries.set(key, value); return true; },
  remove: (key: string) => void entries.delete(key)
});

// In the app's order: the chat store hears about sign-out first.
const store = createConversationStore({ storage: storageOf(user), newId: () => `chat-${++nextId}`, sessionId: () => "session-1" });
onUserStoreCleared(store.reset);
const runtime = createGroupsRuntime({
  store, deviceStorage: storageOf(device), onUserStoreCleared, webOrigin: "https://medeula.example",
  copy: async (text) => void copied.push(text), newId: () => `id-${++nextId}`, sessionId: () => "session-1"
});

const room = "room-aaaa-0001";
const other = "room-bbbb-0002";
const code = "invite-code-1";
const asha = { email: "asha@example.com", token: "asha-1", name: "Asha" };
const bimal = { email: "bimal@example.com", token: "bimal-1", name: "Bimal" };

const summary = (id: string, title = id) => ({ id, type: "group", title, role: "owner", createdAt: 1, updatedAt: 1, memberCount: 2 });
const member = (userId: string, role = "member") => ({ userId, displayName: userId, role, joinedAt: 1 });
const cloud = (id: string, extra: Partial<CloudMessage> = {}): CloudMessage =>
  ({ id, seq: "1", role: "user", senderType: "user", senderId: "someone", text: id, includeWeb: true, sections: [], status: "complete", createdAt: 1, ...extra });
const calculator = cloud("tool", { calc: { toolId: "bmi", state: { weight: "50" }, result: null, updatedBy: "someone", updatedAt: 1 } });
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const settle = () => vi.advanceTimersByTimeAsync(50);

let routes: Record<string, () => Response | Promise<Response>>;
let calls: { route: string; token: string | undefined }[];

function hold(route: string): (response: Response) => Promise<void> {
  let release: (response: Response) => void = () => undefined;
  const reply = new Promise<Response>((resolve) => { release = resolve; });
  routes[route] = () => reply;
  return async (response) => {
    release(response);
    await settle();
  };
}

const eraseUserStore = () => {
  user.clear();
  cleared.forEach((notify) => notify());
};

// What the session and <GroupsHost /> do, in their order.
async function signIn(person: typeof asha) {
  if (user.get("owner") !== person.email) eraseUserStore();
  user.set("owner", person.email);
  store.setSession(person);
  runtime.setAccount(person);
  await settle();
}
function expire() {
  store.setSession(null);
  runtime.setAccount(null);
}
function signOut() {
  eraseUserStore();
  expire();
}

async function ashaInRoom() {
  await signIn(asha);
  store.openConversation(room);
  runtime.openRoom(room);
  await settle();
}
// Bimal is in the same group, so a late answer finds a group with the same ID.
async function changeToBimal() {
  signOut();
  await signIn(bimal);
  store.openConversation(room);
  runtime.openRoom(room);
  await settle();
  store.setError("");
}

// Every group that was on screen at any moment. The next list from the server would hide a wrong one again.
const shown = new Set<string>();
store.subscribe(() => store.getState().conversations.forEach((item) => shown.add(item.id)));

const groups = () => store.getState().conversations.map((item) => item.id);
const roster = () => runtime.members.roster.get();

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  copied.length = 0;
  shown.clear();
  device.clear();
  calls = [];
  routes = {
    "GET health": () => json({ webAvailable: true }),
    "GET conversations": () => json({ available: true, viewerId: "me", conversations: [summary(room)] }),
    [`GET conversations/${room}/messages`]: () => json({ messages: [calculator] }),
    [`GET rooms/${room}/members`]: () => json({ members: [member("me", "owner"), member("rohan")] }),
    [`GET rooms/${room}/blocks`]: () => json({ blocks: [] }),
    "POST realtime/negotiate": () => json({ enabled: false })
  };
  configureApi({
    baseUrl: "http://localhost:7071",
    fetch: async (url, init) => {
      const route = `${init?.method ?? "GET"} ${new URL(url).pathname.replace("/api/", "")}`;
      calls.push({ route, token: new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") });
      const reply = routes[route];
      if (!reply) throw new Error(`Unexpected request: ${route}`);
      return reply();
    }
  });
});

afterEach(() => {
  signOut();
  runtime.pendingJoin.clear();
  vi.useRealTimers();
});

describe("work that ends after another person signed in", () => {
  it("does not add the previous person's joined group, or use up a newer invite", async () => {
    await signIn(asha);
    runtime.pendingJoin.keep(code);
    const release = hold("POST rooms/join");
    void runtime.joinPendingGroup();
    signOut();
    runtime.pendingJoin.keep(code);
    await signIn(bimal);
    await release(json({ conversation: summary(other), alreadyMember: false }));
    expect(shown).not.toContain(other);
    expect(runtime.pendingJoin.code.get()).not.toBeNull();
  });

  it("does not show the previous person's new group", async () => {
    await signIn(asha);
    const release = hold("POST rooms");
    void runtime.createGroup("Private");
    signOut();
    await signIn(bimal);
    await release(json({ conversation: summary(other, "Private") }, 201));
    expect(shown).not.toContain(other);
  });

  it.each([["nobody", async () => signOut()], ["someone else", changeToBimal]])("does not copy an invite once %s is signed in", async (_who, change) => {
    await ashaInRoom();
    const release = hold(`POST rooms/${room}/invites`);
    const copying = runtime.members.copyInvite(room);
    await change();
    await release(json({ code, expiresAt: 1 }));
    expect(await copying).toBe(false);
    expect(copied).toEqual([]);
    expect(roster().copiedId).toBeNull();
  });

  it("does not leave, or report a failure, for the next person", async () => {
    for (const reply of [json({ ok: true }), json({ error: "No." }, 500)]) {
      await ashaInRoom();
      const release = hold(`DELETE rooms/${room}/members/me`);
      void runtime.members.leave(room);
      await changeToBimal();
      await release(reply);
      expect(groups()).toEqual([room]);
      expect(store.getState().error).toBe("");
      signOut();
    }
  });

  it("does not show member lists and results to the next person", async () => {
    await ashaInRoom();
    const list = hold(`GET rooms/${room}/members`);
    void runtime.members.load(room);
    const removal = hold(`DELETE rooms/${room}/members/rohan`);
    void runtime.members.removeMember({ userId: "rohan", displayName: "Rohan", role: "member", joinedAt: 1 });
    routes[`GET rooms/${room}/members`] = () => json({ members: [member("me", "owner"), member("rohan")] });
    await changeToBimal();
    const before = roster();
    await list(json({ members: [member("stranger")] }));
    await removal(json({ ok: true }));
    expect(roster()).toEqual(before);
  });

  it("does not close the next person's group when the previous one was removed from it", async () => {
    await ashaInRoom();
    const list = hold("GET conversations");
    void runtime.live.checkAccess(room);
    routes["GET conversations"] = () => json({ available: true, viewerId: "me", conversations: [summary(room)] });
    await changeToBimal();
    await list(json({ available: true, viewerId: "asha", conversations: [] }));
    expect(groups()).toEqual([room]);
    expect(store.getState().error).toBe("");
  });

  it("does not send, ask or share a calculator in the next person's name", async () => {
    await ashaInRoom();
    const release = hold(`POST rooms/${room}/messages`);
    void runtime.sender.send("@medeula explain");
    void runtime.sender.shareCalculator("bmi", "BMI");
    await changeToBimal();
    const before = store.getState();
    calls = [];
    await release(json({ message: cloud("late", { senderId: "asha" }), shouldInvokeBot: true }));
    expect(calls).toEqual([]);
    expect(store.getState()).toEqual(before);
  });

  it("does not delete or save a calculator on the next person's screen", async () => {
    await ashaInRoom();
    const deletion = hold(`DELETE rooms/${room}/messages/tool`);
    const save = hold(`PATCH rooms/${room}/messages/tool`);
    const message = store.getState().conversations[0].messages[0];
    void runtime.sender.deleteCalculator(room, message);
    runtime.calcSaves.change(room, message, { state: { weight: "70" }, result: null });
    runtime.calcSaves.flush();
    await changeToBimal();
    const before = store.getState();
    await deletion(json({ error: "No." }, 500));
    await save(json({ error: "No." }, 500));
    expect(store.getState()).toEqual(before);
    expect(runtime.calcSaves.drafts.get()).toEqual({});
  });
});

describe("work of the same person", () => {
  it("goes on when their sign-in is renewed", async () => {
    await signIn(asha);
    const release = hold("POST rooms");
    void runtime.createGroup("Renal");
    const renewed = { ...asha, token: "asha-2" };
    store.setSession(renewed);
    runtime.setAccount(renewed);
    await release(json({ conversation: summary(other, "Renal") }, 201));
    expect(shown).toContain(other);
  });

  it("does not go on after they signed out and in again", async () => {
    await signIn(asha);
    const release = hold("POST rooms");
    void runtime.createGroup("Renal");
    signOut();
    await signIn(asha);
    await release(json({ conversation: summary(other, "Renal") }, 201));
    expect(shown).not.toContain(other);
  });

  it("saves a calculator with the renewed sign-in", async () => {
    await ashaInRoom();
    routes[`PATCH rooms/${room}/messages/tool`] = () => json({ message: calculator });
    runtime.calcSaves.change(room, store.getState().conversations[0].messages[0], { state: { weight: "70" }, result: null });
    runtime.setAccount({ ...asha, token: "asha-2" });
    runtime.calcSaves.flush();
    await settle();
    expect(calls.findLast(({ route }) => route.startsWith("PATCH"))?.token).toBe("asha-2");
  });
});

describe("a waiting invite", () => {
  const joins = () => calls.filter(({ route }) => route === "POST rooms/join").map(({ token }) => token);
  const waiting = () => runtime.pendingJoin.code.get();
  beforeEach(() => {
    routes["POST rooms/join"] = () => json({ conversation: summary(other), alreadyMember: false });
  });

  it("opened while signed out is joined by the first person to sign in", async () => {
    runtime.pendingJoin.keep(code);
    await signIn(asha);
    expect(waiting()).not.toBeNull();
    await runtime.joinPendingGroup();
    expect(joins()).toEqual([asha.token]);
    expect(waiting()).toBeNull();
  });

  it("opened while signed in is dropped on sign-out", async () => {
    await signIn(asha);
    runtime.pendingJoin.keep(code);
    signOut();
    expect(waiting()).toBeNull();
    expect(device.size).toBe(0);
  });

  it("belongs to the person who signed in for it", async () => {
    runtime.pendingJoin.keep(code);
    await signIn(asha);
    signOut();
    expect(waiting()).toBeNull();
  });

  it("is not passed to someone else when a sign-in expires", async () => {
    await signIn(asha);
    runtime.pendingJoin.keep(code);
    expire();
    expect(waiting()).not.toBeNull();
    await signIn(bimal);
    expect(waiting()).toBeNull();
    await runtime.joinPendingGroup();
    expect(joins()).toEqual([]);
  });

  it("is not used after an hour, even if the app stayed open", async () => {
    runtime.pendingJoin.keep(code);
    await vi.advanceTimersByTimeAsync(61 * 60 * 1000);
    await signIn(asha);
    await runtime.joinPendingGroup();
    expect(joins()).toEqual([]);
    expect(waiting()).toBeNull();
  });
});
