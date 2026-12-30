import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApi } from "@pluto/shared/api";
import type { ConversationSummary } from "@pluto/shared/contract";
import type { Message } from "@pluto/shared/history";
import { createConversationCache } from "../src/conversations/cache";
import { createConversationStore } from "../src/conversations/store";

// Deleting and renaming chats while the phone is offline, just started, or waiting for an older list.

const now = 1_800_000_000_000;
const person = { token: "token-1", email: "doc@example.com" };
const chatA = "chat-aaaa-0001";
const chatB = "chat-bbbb-0002";

function memoryStorage() {
  const entries = new Map<string, string>();
  return {
    entries,
    get: (key: string) => entries.get(key) ?? null,
    set: (key: string, value: string) => { entries.set(key, value); return true; },
    remove: (key: string) => void entries.delete(key)
  };
}

type Handler = () => Response | Promise<Response>;
let routes: Record<string, Handler>;
let calls: string[];
let storage: ReturnType<typeof memoryStorage>;
// The account as the server has it. Deletes and renames change it.
let account: Map<string, ConversationSummary>;

const summary = (id: string, title = `Title ${id}`): ConversationSummary =>
  ({ id, type: "direct", title, role: "owner", createdAt: now, updatedAt: now, memberCount: 1 });
const question = (id: string): Message => ({ id, role: "user", text: "Question", includeWeb: true, sections: [], status: "complete" });
const listNow = () => Response.json({ available: true, viewerId: "me", conversations: [...account.values()] });
const offline = () => { throw new TypeError("Network request failed"); };
const settle = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);
const writes = () => calls.filter((call) => !call.startsWith("GET"));

function createStore() {
  let next = 0;
  return createConversationStore({ storage, newId: () => `generated-${++next}`, sessionId: () => "session-1", now: () => now });
}
const titles = (store: ReturnType<typeof createStore>) => store.getState().conversations.map((item) => item.title).sort();

async function signedInStore() {
  const store = createStore();
  store.setSession(person);
  await settle();
  return store;
}

// The app was used online before, and is now opened again without a connection.
async function startedOffline() {
  (await signedInStore()).saveNow();
  routes["GET conversations"] = offline;
  calls = [];
  return signedInStore();
}
async function reconnect(store: ReturnType<typeof createStore>) {
  routes["GET conversations"] = listNow;
  store.refresh();
  await settle();
}

// The server answers with the list as it was when it was asked.
function holdList(): () => Promise<void> {
  const answer = listNow();
  let release: (response: Response) => void = () => undefined;
  const reply = new Promise<Response>((resolve) => { release = resolve; });
  routes["GET conversations"] = () => reply;
  return async () => {
    release(answer);
    await settle();
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now });
  storage = memoryStorage();
  account = new Map([chatA, chatB].map((id) => [id, summary(id)]));
  calls = [];
  routes = {
    "GET health": () => Response.json({ webAvailable: true }),
    "GET conversations": listNow,
    [`DELETE conversations/${chatA}`]: () => { account.delete(chatA); return new Response(null, { status: 204 }); },
    [`PATCH conversations/${chatA}`]: () => {
      account.set(chatA, summary(chatA, "New title"));
      return Response.json({ conversation: account.get(chatA) });
    }
  };
  configureApi({
    baseUrl: "http://localhost:7071",
    fetch: async (url, init) => {
      const route = `${init?.method ?? "GET"} ${new URL(url).pathname.replace("/api/", "")}`;
      calls.push(route);
      return routes[route]?.() ?? Response.json({ error: "Not found." }, { status: 404 });
    }
  });
});

afterEach(() => {
  configureApi({});
  vi.useRealTimers();
});

describe("with a connection", () => {
  it("deletes and renames on the server too, and both last", async () => {
    const store = await signedInStore();
    await store.renameConversation(chatA, "New title");
    expect(titles(store)).toEqual(["New title", `Title ${chatB}`]);
    await store.deleteConversation(chatA);
    await reconnect(store);
    expect(titles(store)).toEqual([`Title ${chatB}`]);
    expect(store.getState().error).toBe("");
  });

  it("puts the old title back when the server refuses the new one", async () => {
    const store = await signedInStore();
    routes[`PATCH conversations/${chatA}`] = () => Response.json({}, { status: 500 });
    await store.renameConversation(chatA, "New title");
    expect(titles(store)).toEqual([`Title ${chatA}`, `Title ${chatB}`]);
    expect(store.getState().error).toContain("Could not rename");
  });

  it("puts a chat back, and says so, when the connection is lost after the list arrived", async () => {
    const store = await signedInStore();
    routes[`DELETE conversations/${chatA}`] = offline;
    await store.deleteConversation(chatA);
    expect(titles(store)).toHaveLength(2);
    expect(store.getState().error).toContain("Could not delete");
  });
});

describe("before the first list of this start has arrived", () => {
  it("shows the saved chats", async () => {
    const store = await startedOffline();
    expect(titles(store)).toHaveLength(2);
    expect(store.getState().cloudAvailable).toBe(false);
  });

  it("puts a chat back at once when it cannot be deleted, with its messages and its calculators", async () => {
    routes[`GET conversations/${chatA}/messages`] = () => Response.json({ messages: [{ ...question("m1"), seq: "1", senderType: "user", senderId: "me", createdAt: now }] });
    const store = await startedOffline();
    const removed = vi.fn();
    store.onRemoved(removed);
    routes[`DELETE conversations/${chatA}`] = offline;
    const refused = store.deleteConversation(chatA);
    expect(titles(store)).toEqual([`Title ${chatB}`]);
    store.saveNow();
    await refused;
    expect(titles(store)).toHaveLength(2);
    expect(store.getState().error).toContain("Could not delete");
    expect(removed).not.toHaveBeenCalled();
    store.saveNow();
    expect(createConversationCache(storage).messages(chatA)?.map((message) => message.id)).toEqual(["m1"]);
  });

  it("deletes on the server when it can be reached after all", async () => {
    const store = await startedOffline();
    const removed = vi.fn();
    store.onRemoved(removed);
    await store.deleteConversation(chatA);
    expect(account.has(chatA)).toBe(false);
    expect(removed).toHaveBeenCalledWith(chatA);
    await reconnect(store);
    expect(titles(store)).toEqual([`Title ${chatB}`]);
    expect(store.getState().error).toBe("");
  });

  it("puts the old title back at once when the new one cannot be saved", async () => {
    const store = await startedOffline();
    routes[`PATCH conversations/${chatA}`] = offline;
    await store.renameConversation(chatA, "New title");
    expect(titles(store)).toContain(`Title ${chatA}`);
    expect(store.getState().error).toContain("Could not rename");
  });

  it("clears nothing, also not on this phone, while the account cannot be reached", async () => {
    const store = await startedOffline();
    const before = new Map(storage.entries);
    await store.clearHistory();
    store.saveNow();
    expect(titles(store)).toHaveLength(2);
    expect(storage.entries).toEqual(before);
    expect(store.getState()).toMatchObject({ busy: false, error: expect.stringContaining("could not be deleted") });
  });

  it("clears the account too when it can be reached after all", async () => {
    const store = await startedOffline();
    routes["GET conversations"] = listNow;
    routes[`DELETE conversations/${chatB}`] = () => { account.delete(chatB); return new Response(null, { status: 204 }); };
    await store.clearHistory();
    expect(account.size).toBe(0);
    expect(store.getState()).toMatchObject({ conversations: [], busy: false, error: "" });
  });

  it("clears nothing when it is stopped while the account is being asked", async () => {
    const store = await startedOffline();
    const answerList = holdList();
    const clearing = store.clearHistory();
    expect(store.getState().busy).toBe(true);
    store.stop();
    await answerList();
    await clearing;
    expect(titles(store)).toHaveLength(2);
    expect(writes()).toEqual([]);
    expect(store.getState()).toMatchObject({ busy: false, error: "" });
  });
});

describe("while an older list is on its way", () => {
  it("does not bring back a chat that was deleted meanwhile", async () => {
    const store = await signedInStore();
    const answerList = holdList();
    store.refresh();
    await store.deleteConversation(chatA);
    await answerList();
    expect(titles(store)).toEqual([`Title ${chatB}`]);
  });

  it("does not bring back the title from before a rename", async () => {
    const store = await signedInStore();
    const answerList = holdList();
    store.refresh();
    await store.renameConversation(chatA, "New title");
    await answerList();
    expect(titles(store)).toContain("New title");
  });
});

describe("a list that arrives before the server has confirmed the change", () => {
  // Refreshing at this moment is common: it happens when the app returns to the screen.
  function holdChange(route: string) {
    let release: (response: Response) => void = () => undefined;
    const reply = new Promise<Response>((resolve) => { release = resolve; });
    routes[route] = () => reply;
    return release;
  }

  it("does not show a chat that is being deleted, or offer it for import", async () => {
    const store = await signedInStore();
    const answer = holdChange(`DELETE conversations/${chatA}`);
    const deleting = store.deleteConversation(chatA);
    store.refresh();
    await settle();
    expect(titles(store)).toEqual([`Title ${chatB}`]);
    expect(store.getState().pendingImport).toEqual([]);
    answer(Response.json({}, { status: 500 }));
    await deleting;
    expect(titles(store)).toHaveLength(2);
  });

  it("does not show the old title of a chat that is being renamed", async () => {
    const store = await signedInStore();
    const answer = holdChange(`PATCH conversations/${chatA}`);
    const renaming = store.renameConversation(chatA, "New title");
    store.refresh();
    await settle();
    expect(titles(store)).toContain("New title");
    answer(Response.json({}, { status: 500 }));
    await renaming;
    expect(titles(store)).toContain(`Title ${chatA}`);
  });
});

describe("a server that keeps no chats", () => {
  it("is not asked to delete, rename or clear", async () => {
    await signedInStore().then((store) => store.saveNow());
    routes["GET conversations"] = () => Response.json({ available: false, conversations: [] });
    calls = [];
    const store = await signedInStore();
    await store.renameConversation(chatA, "New title");
    await store.deleteConversation(chatB);
    expect(titles(store)).toEqual(["New title"]);
    await store.clearHistory();
    expect(store.getState()).toMatchObject({ conversations: [], busy: false, error: "" });
    expect(writes()).toEqual([]);
  });
});

describe("a chat that exists only on this phone", () => {
  async function withLocalChat() {
    createConversationCache(storage).save([{ id: chatA, title: "Only here", updatedAt: now, messages: [question("m1")] }]);
    account.clear();
    routes[`PATCH conversations/${chatA}`] = () => Response.json({ error: "Not found." }, { status: 404 });
    return signedInStore();
  }

  it("is deleted without asking the server", async () => {
    const store = await withLocalChat();
    expect(store.getState().pendingImport).toHaveLength(1);
    await store.deleteConversation(chatA);
    expect(titles(store)).toEqual([]);
    expect(writes()).toEqual([]);
  });

  it("can be renamed", async () => {
    const store = await withLocalChat();
    await store.renameConversation(chatA, "New title");
    expect(titles(store)).toEqual(["New title"]);
  });
});

describe("chat titles", () => {
  it("do not end in half an emoji", async () => {
    account.clear();
    routes["POST chat"] = () => new Response(`${JSON.stringify({ type: "done" })}\n`);
    const store = await signedInStore();
    const sending = store.send(`${"x".repeat(59)}😀 and more`);
    await settle();
    await sending;
    expect(store.getState().conversations[0].title).toBe("x".repeat(59));
  });

  it("do not show half an emoji that the server cut", async () => {
    account = new Map([[chatA, summary(chatA, "Iron \ud83d")], [chatB, summary(chatB, "Folate \ufffd")]]);
    expect(titles(await signedInStore())).toEqual(["Folate", "Iron"]);
  });

  it("do not end in half an emoji after a rename", async () => {
    const store = await signedInStore();
    void store.renameConversation(chatA, `${"x".repeat(99)}😀`);
    expect(titles(store)).toContain("x".repeat(99));
    await settle();
  });
});
