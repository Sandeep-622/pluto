import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApi } from "@pluto/shared/api";
import type { RoomMember } from "@pluto/shared/contract";
import { createConversationStore } from "../src/conversations/store";
import { createGroupsRuntime } from "../src/groups/create-runtime";
import { canRemoveMember, inviteLink } from "../src/groups/room-roster";

// The members panel, invite links and joining.

const now = 1_800_000_000_000;
const room = "room-aaaa-0001";
const person = { email: "asha@example.com", token: "asha-1", name: "Asha" };
const storageOf = (entries: Map<string, string>) => ({
  get: (key: string) => entries.get(key) ?? null,
  set: (key: string, value: string) => { entries.set(key, value); return true; },
  remove: (key: string) => void entries.delete(key)
});
const summary = (memberCount = 2, role = "owner") => ({ id: room, type: "group", title: "Cardiology", role, createdAt: now, updatedAt: now, memberCount });
const member = (userId: string, role: RoomMember["role"] = "member"): RoomMember => ({ userId, displayName: userId, role, joinedAt: 1 });
const listOf = (...conversations: unknown[]) => () => Response.json({ available: true, viewerId: "me", conversations });
const settle = (ms = 50) => vi.advanceTimersByTimeAsync(ms);

let routes: Record<string, () => Response | Promise<Response>>;
let calls: string[];
let user: Map<string, string>;
let copy: (text: string) => Promise<unknown>;
let app: ReturnType<typeof createApp>;

function createStore() {
  let next = 0;
  return createConversationStore({ storage: storageOf(user), newId: () => `chat-${++next}`, sessionId: () => "session-1", now: () => now });
}

function createApp(webOrigin: string | undefined = "https://medeula.example") {
  let next = 0;
  const store = createStore();
  const runtime = createGroupsRuntime({
    store, deviceStorage: storageOf(new Map()), onUserStoreCleared: () => undefined, webOrigin,
    copy: (text) => copy(text), newId: () => `id-${++next}`, sessionId: () => "session-1"
  });
  return { store, runtime };
}

async function openRoom(next = createApp()) {
  app = next;
  app.store.setSession(person);
  app.runtime.setAccount(person);
  await settle();
  app.store.openConversation(room);
  app.runtime.openRoom(room);
  await settle();
}
const roster = () => app.runtime.members.roster.get();
const names = () => roster().members.map((item) => item.userId);
const group = () => app.store.getState().conversations.find((item) => item.id === room);

// Answers the next requests to a route in any order.
function holdAll(route: string): ((response: Response) => void)[] {
  const waiting: ((response: Response) => void)[] = [];
  routes[route] = () => new Promise<Response>((resolve) => waiting.push(resolve));
  return waiting;
}

beforeEach(() => {
  vi.useFakeTimers({ now });
  user = new Map();
  copy = async () => undefined;
  calls = [];
  routes = {
    "GET health": () => Response.json({ webAvailable: true }),
    "GET conversations": listOf(summary()),
    [`GET conversations/${room}/messages`]: () => Response.json({ messages: [] }),
    [`GET rooms/${room}/members`]: () => Response.json({ members: [member("me", "owner"), member("rohan")] }),
    [`GET rooms/${room}/blocks`]: () => Response.json({ blocks: [] }),
    [`POST rooms/${room}/invites`]: () => Response.json({ code: "invite code/1", expiresAt: now + 1000 }),
    "POST realtime/negotiate": () => Response.json({ enabled: false })
  };
  configureApi({
    baseUrl: "http://localhost:7071",
    fetch: async (url, init) => {
      const route = `${init?.method ?? "GET"} ${new URL(url).pathname.replace("/api/", "")}`;
      calls.push(route);
      const reply = routes[route];
      if (!reply) throw new Error(`Unexpected request: ${route}`);
      return reply();
    }
  });
});

afterEach(() => {
  app.runtime.setAccount(null);
  app.store.reset();
  configureApi({});
  vi.useRealTimers();
});

describe("the member list", () => {
  it("loads when the group opens and corrects the count in the drawer", async () => {
    routes["GET conversations"] = listOf(summary(9));
    await openRoom();
    expect(names()).toEqual(["me", "rohan"]);
    expect(group()?.memberCount).toBe(2);
  });

  it("keeps the last list when a new one cannot be loaded", async () => {
    await openRoom();
    routes[`GET rooms/${room}/members`] = () => Response.json({}, { status: 503 });
    await app.runtime.members.load(room);
    expect(names()).toEqual(["me", "rohan"]);
    expect(group()).toBeDefined();
  });

  it("an older answer does not replace a newer one", async () => {
    await openRoom();
    const answers = holdAll(`GET rooms/${room}/members`);
    void app.runtime.members.load(room);
    void app.runtime.members.load(room);
    await settle();
    answers[1](Response.json({ members: [member("me", "owner"), member("rohan"), member("new-member")] }));
    await settle();
    answers[0](Response.json({ members: [member("me", "owner"), member("rohan")] }));
    await settle();
    expect(names()).toContain("new-member");
  });

  // The saved list accepts only counts of 1 or more. A saved 0 made every chat unreadable at the next start.
  it("an empty list does not make every saved chat unreadable", async () => {
    routes[`GET rooms/${room}/members`] = () => Response.json({ members: [] });
    await openRoom();
    app.store.saveNow();
    const restarted = createStore();
    restarted.setSession(person);
    const { conversations, storageError } = restarted.getState();
    restarted.reset();
    expect(storageError).toBe("");
    expect(conversations).toHaveLength(1);
  });
});

describe("removing a member", () => {
  it("is not undone by a list that was requested before", async () => {
    await openRoom();
    const lists = holdAll(`GET rooms/${room}/members`);
    void app.runtime.members.load(room);
    routes[`DELETE rooms/${room}/members/rohan`] = () => Response.json({ ok: true });
    await app.runtime.members.removeMember(member("rohan"));
    lists[0](Response.json({ members: [member("me", "owner"), member("rohan")] }));
    await settle();
    expect(names()).toEqual(["me"]);
  });

  it("is offered only to the owner, and never for the owner", () => {
    expect(canRemoveMember(true, member("rohan"))).toBe(true);
    expect(canRemoveMember(true, member("me", "owner"))).toBe(false);
    expect(canRemoveMember(false, member("rohan"))).toBe(false);
  });

  it("takes the person off the list, updates the count and shows them as blocked", async () => {
    await openRoom();
    routes[`DELETE rooms/${room}/members/rohan`] = () => Response.json({ ok: true });
    routes[`GET rooms/${room}/blocks`] = () => Response.json({ blocks: [{ userId: "rohan", displayName: "rohan", blockedAt: now }] });
    await app.runtime.members.removeMember(member("rohan"));
    expect(names()).toEqual(["me"]);
    expect(group()?.memberCount).toBe(1);
    expect(roster().blocks.map((item) => item.userId)).toEqual(["rohan"]);
    expect(roster().busyUserId).toBeNull();
  });

  it("sends one request when Remove is tapped twice", async () => {
    await openRoom();
    const answers = holdAll(`DELETE rooms/${room}/members/rohan`);
    void app.runtime.members.removeMember(member("rohan"));
    void app.runtime.members.removeMember(member("rohan"));
    await settle();
    expect(answers).toHaveLength(1);
    answers[0](Response.json({ ok: true }));
    await settle();
  });

  it("asks nothing for someone who is not the owner", async () => {
    routes["GET conversations"] = listOf(summary(2, "member"));
    await openRoom();
    await app.runtime.members.removeMember(member("rohan"));
    expect(calls.filter((call) => call.startsWith("DELETE"))).toEqual([]);
  });
});

describe("invite links", () => {
  it("keep codes with special characters intact", () => {
    const link = inviteLink("https://medeula.example", "a b/&c");
    expect(new URL(link).searchParams.get("code")).toBe("a b/&c");
  });

  it("say Copied for a moment", async () => {
    const copied: string[] = [];
    copy = async (text) => copied.push(text);
    await openRoom();
    expect(await app.runtime.members.copyInvite(room)).toBe(true);
    expect(copied).toEqual([inviteLink("https://medeula.example", "invite code/1")]);
    expect(roster().copiedId).toBe(room);
    await settle(3000);
    expect(roster().copiedId).toBeNull();
  });

  it("explain a build without a web address", async () => {
    app = createApp("");
    await openRoom(app);
    expect(await app.runtime.members.copyInvite(room)).toBe(false);
    expect(app.store.getState().error).toContain("not set up");
  });

  it("report a clipboard that refuses the link", async () => {
    copy = async () => { throw new Error("Clipboard is not available"); };
    await openRoom();
    expect(await app.runtime.members.copyInvite(room)).toBe(false);
    expect(app.store.getState().error).not.toBe("");
  });
});

describe("leaving a group", () => {
  it("keeps the group and says so when the server cannot be reached", async () => {
    await openRoom();
    routes[`DELETE rooms/${room}/members/me`] = () => { throw new TypeError("Network request failed"); };
    await app.runtime.members.leave(room);
    expect(group()).toBeDefined();
    expect(app.store.getState().error).toContain("Could not leave");
  });

  it("an older list does not bring the group back", async () => {
    await openRoom();
    const lists = holdAll("GET conversations");
    app.store.refresh();
    await settle();
    routes[`DELETE rooms/${room}/members/me`] = () => Response.json({ ok: true });
    await app.runtime.members.leave(room);
    expect(group()).toBeUndefined();
    lists[0](listOf(summary())());
    await settle();
    expect(group()).toBeUndefined();
  });
});

describe("joining from an invite", () => {
  it("opens the group", async () => {
    routes["GET conversations"] = listOf();
    routes["POST rooms/join"] = () => Response.json({ conversation: summary(), alreadyMember: false });
    app = createApp();
    app.store.setSession(person);
    app.runtime.setAccount(person);
    await settle();
    app.runtime.pendingJoin.keep("invite-1");
    routes["GET conversations"] = listOf(summary());
    await app.runtime.joinPendingGroup();
    await settle();
    expect(app.store.getState().activeId).toBe(room);
    expect(app.runtime.pendingJoin.code.get()).toBeNull();
  });

  const offline = () => { throw new TypeError("Network request failed"); };
  const busyServer = (status: number) => () => Response.json({ error: "Please try again." }, { status });

  it.each([["no connection", offline], ["status 401", busyServer(401)], ["status 429", busyServer(429)], ["status 503", busyServer(503)]])("keeps the invite with %s and joins later", async (_name, failure) => {
    await openRoom();
    app.runtime.pendingJoin.keep("invite-1");
    routes["POST rooms/join"] = failure;
    expect(await app.runtime.joinPendingGroup()).toBe("waiting");
    expect(app.runtime.pendingJoin.code.get()).toBe("invite-1");
    expect(app.store.getState().error).toContain("Your invite is kept");
    routes["POST rooms/join"] = () => Response.json({ conversation: summary(), alreadyMember: false });
    expect(await app.runtime.joinPendingGroup()).toBe("done");
    expect(app.runtime.pendingJoin.code.get()).toBeNull();
    expect(app.store.getState().error).toBe("");
  });

  it("mentions the delay once, not after every try", async () => {
    await openRoom();
    app.runtime.pendingJoin.keep("invite-1");
    routes["POST rooms/join"] = offline;
    await app.runtime.joinPendingGroup();
    app.store.setError("");
    await app.runtime.joinPendingGroup();
    expect(app.store.getState().error).toBe("");
  });

  it("sends one request when two tries overlap", async () => {
    await openRoom();
    app.runtime.pendingJoin.keep("invite-1");
    const answers = holdAll("POST rooms/join");
    const tries = [app.runtime.joinPendingGroup(), app.runtime.joinPendingGroup()];
    await settle();
    expect(answers).toHaveLength(1);
    answers[0](Response.json({ conversation: summary(), alreadyMember: true }));
    expect(await Promise.all(tries)).toEqual(["done", "done"]);
  });

  it("drops an invite the server refuses, and shows the reason", async () => {
    await openRoom();
    app.runtime.pendingJoin.keep("invite-1");
    routes["POST rooms/join"] = () => Response.json({ error: "This invite has expired." }, { status: 410 });
    await app.runtime.joinPendingGroup();
    expect(app.runtime.pendingJoin.code.get()).toBeNull();
    expect(app.store.getState().error).toBe("This invite has expired.");
  });
});
