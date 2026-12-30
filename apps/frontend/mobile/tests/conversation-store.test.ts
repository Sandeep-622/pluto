import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApi } from "@pluto/shared/api";
import type { ChatEvent, ConversationSummary } from "@pluto/shared/contract";
import { CHAT_TTL_MS, historyKey, type Message } from "@pluto/shared/history";
import { batchMs, createEventBatcher } from "../src/conversations/event-batcher";
import { activeConversation, activeDraft, activeMessages, appendToDraft, mergeServerMessages } from "../src/conversations/state";
import { createConversationStore } from "../src/conversations/store";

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

const summary = (id: string, updatedAt = now, type: "direct" | "group" = "direct"): ConversationSummary =>
  ({ id, type, title: `Title ${id}`, role: "owner", createdAt: now, updatedAt, memberCount: 1 });
const cloudMessage = (id: string, role: "user" | "assistant", text: string) =>
  ({ id, seq: `seq-${id}`, role, senderType: role, senderId: "me", text, includeWeb: true, sections: [], status: "complete", createdAt: now });
const question = (id: string, text = "Question"): Message => ({ id, role: "user", text, includeWeb: true, sections: [], status: "complete" });

function stream(events: ChatEvent[]): Response {
  return new Response(events.map((event) => `${JSON.stringify(event)}\n`).join(""));
}
const finished: ChatEvent[] = [
  { type: "start", section: "combined" },
  { type: "delta", section: "combined", text: "Iron " },
  { type: "delta", section: "combined", text: "is low." },
  { type: "section-done", section: "combined" },
  { type: "done" }
];

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>;
let routes: Record<string, Handler>;
let calls: { route: string; body: unknown }[];
let storage: ReturnType<typeof memoryStorage>;

function createStore() {
  let next = 0;
  return createConversationStore({ storage, newId: () => `generated-${++next}`, sessionId: () => "session-1", now: () => now });
}

// Signs in and waits until the list and the open chat have loaded.
async function signedInStore() {
  const store = createStore();
  store.setSession(person);
  await settle();
  return store;
}
const settle = () => vi.advanceTimersByTimeAsync(1000);

beforeEach(() => {
  vi.useFakeTimers({ now });
  storage = memoryStorage();
  calls = [];
  routes = {
    "GET health": () => Response.json({ webAvailable: true }),
    "GET conversations": () => Response.json({ available: true, conversations: [], viewerId: "me" }),
    "POST chat": () => stream(finished)
  };
  configureApi({
    baseUrl: "http://localhost:7071",
    fetch: async (url, init) => {
      const route = `${init?.method ?? "GET"} ${new URL(url).pathname.replace("/api/", "")}`;
      calls.push({ route, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
      const handler = routes[route];
      if (!handler) return Response.json({ error: "Not found." }, { status: 404 });
      return handler(init);
    }
  });
});

afterEach(() => {
  configureApi({});
  vi.useRealTimers();
});

describe("opening chats", () => {
  it("opens the newest chat after the first list arrives and loads its messages", async () => {
    routes["GET conversations"] = () => Response.json({ available: true, conversations: [summary(chatA, now - 5), summary(chatB, now)] });
    routes[`GET conversations/${chatB}/messages`] = () => Response.json({ messages: [cloudMessage("m1", "user", "Hello")] });
    const store = await signedInStore();
    expect(store.getState().activeId).toBe(chatB);
    expect(activeMessages(store.getState()).map((message) => message.text)).toEqual(["Hello"]);
    expect(store.getState().messagesStatus).toBe("ready");
  });

  it("stays on New case when the person chose it before the list arrived", async () => {
    routes["GET conversations"] = () => Response.json({ available: true, conversations: [summary(chatA)] });
    const store = createStore();
    store.setSession(person);
    store.newCase();
    await settle();
    expect(store.getState().activeId).toBeNull();
  });

  it("opens a chat that a link asked for before sign-in", async () => {
    routes["GET conversations"] = () => Response.json({ available: true, conversations: [summary(chatB, now), summary(chatA, now - 5)] });
    routes[`GET conversations/${chatA}/messages`] = () => Response.json({ messages: [cloudMessage("m1", "user", "Linked")] });
    const store = createStore();
    store.openConversation(chatA);
    store.setSession(person);
    await settle();
    expect(activeMessages(store.getState())[0]?.text).toBe("Linked");
  });

  it("shows saved chats offline and says when one is not saved", async () => {
    routes["GET conversations"] = () => Response.json({ available: true, conversations: [summary(chatA, now), summary(chatB, now - 5)] });
    routes[`GET conversations/${chatA}/messages`] = () => Response.json({ messages: [cloudMessage("m1", "user", "Saved")] });
    await signedInStore();

    routes = {};
    const offline = await signedInStore();
    expect(activeMessages(offline.getState())[0]?.text).toBe("Saved");
    offline.openConversation(chatB);
    await settle();
    offline.refresh();
    await settle();
    expect(offline.getState().messagesStatus).toBe("failed");
  });
});

describe("the copy on the phone", () => {
  const saved = (id: string, updatedAt: number) => ({ id, title: id, updatedAt, messages: [] });

  it("leaves out chats older than 15 days and deletes their messages", async () => {
    routes = {};
    storage.set(historyKey, JSON.stringify({ version: 1, conversations: [saved(chatA, now), saved(chatB, now - CHAT_TTL_MS - 1)] }));
    storage.set(`${historyKey}:${chatB}`, "old");
    const store = await signedInStore();
    expect(store.getState().conversations.map((item) => item.id)).toEqual([chatA]);
    store.saveNow();
    expect(storage.entries.has(`${historyKey}:${chatB}`)).toBe(false);
  });

  it("warns and keeps an unreadable list until history is cleared", async () => {
    storage.set(historyKey, "{broken");
    const store = await signedInStore();
    expect(store.getState().storageError).toContain("could not be loaded");
    store.setDraft("Hi");
    await store.send();
    await settle();
    expect(storage.get(historyKey)).toBe("{broken");
    await store.clearHistory();
    expect(store.getState().storageError).toBe("");
    expect(JSON.parse(storage.get(historyKey) ?? "")).toEqual({ version: 1, conversations: [] });
  });

  it("keeps at most 30 chats", async () => {
    const many = Array.from({ length: 35 }, (_, index) => summary(`chat-number-${index}`, now - index));
    routes["GET conversations"] = () => Response.json({ available: true, conversations: many });
    const store = await signedInStore();
    expect(store.getState().conversations).toHaveLength(30);
  });

  it("forgets everything on reset, including unsent text", async () => {
    const store = await signedInStore();
    store.setDraft("Private");
    storage.entries.clear();
    store.reset();
    await settle();
    expect(store.getState()).toMatchObject({ ready: false, conversations: [], activeId: null, drafts: {} });
    expect(storage.entries.size).toBe(0);
  });
});

describe("sending", () => {
  it("creates a chat, streams the answer and saves it", async () => {
    const store = await signedInStore();
    const started = vi.fn();
    store.onStarted(started);
    store.setDraft("  What is ferritin?  ");
    const sending = store.send();
    expect(store.getState().busy).toBe(true);
    expect(activeDraft(store.getState())).toBe("");
    await sending;
    const chat = activeConversation(store.getState());
    expect(started).toHaveBeenCalledWith(chat?.id);
    expect(chat?.title).toBe("What is ferritin?");
    expect(chat?.messages[1]).toMatchObject({ status: "complete", sections: [{ text: "Iron is low.", status: "complete" }] });
    expect(store.getState().busy).toBe(false);
    await settle();
    expect(storage.get(`${historyKey}:${chat?.id}`)).toContain("Iron is low.");
  });

  it("shows the new question instead of a calculator revealed before it", async () => {
    const store = await signedInStore();
    store.newCase();
    store.reveal("calc-1");
    void store.send("Question");
    expect(store.getState()).toMatchObject({ reveal: null, endRequests: 1 });
    await settle();
  });

  it("sends the earlier turns of the chat", async () => {
    const answered = { ...cloudMessage("m2", "assistant", ""), sections: [{ kind: "combined", text: "Earlier answer", sources: [{ kind: "books", id: "B1", title: "Book" }], status: "complete" }] };
    routes["GET conversations"] = () => Response.json({ available: true, conversations: [summary(chatA)] });
    routes[`GET conversations/${chatA}/messages`] = () => Response.json({ messages: [cloudMessage("m1", "user", "Earlier"), answered] });
    const store = await signedInStore();
    await store.send("Next");
    expect(calls.find((call) => call.route === "POST chat")?.body).toMatchObject({
      question: "Next", conversationId: chatA, answerFormat: "combined", history: [{ role: "user", content: "Earlier" }, { role: "assistant", content: "Earlier answer" }]
    });
  });

  it("returns the question to the composer when the session was rejected", async () => {
    routes["POST chat"] = () => Response.json({ error: "Sign in again." }, { status: 401 });
    const store = await signedInStore();
    await store.send("Keep me");
    store.setSession(null);
    expect(activeDraft(store.getState())).toBe("Keep me");
    expect(activeMessages(store.getState())[1]).toMatchObject({ status: "error" });
    store.setSession(person);
    expect(activeDraft(store.getState())).toBe("Keep me");
    expect(store.getState().error).toBe("");
  });

  it("marks the answer as failed with the server's message", async () => {
    routes["POST chat"] = () => Response.json({ error: "Too many questions." }, { status: 429 });
    const store = await signedInStore();
    await store.send("Hello");
    expect(store.getState().error).toBe("Too many questions.");
    expect(activeMessages(store.getState())[1]?.sections[0]).toMatchObject({ status: "error", notice: "Too many questions." });
  });

  it("stops at once and keeps the text so far", async () => {
    routes["POST chat"] = (init) => new Response(new ReadableStream({
      start(controller) {
        const send = (event: ChatEvent) => controller.enqueue(new TextEncoder().encode(`${JSON.stringify(event)}\n`));
        send({ type: "start", section: "combined" });
        send({ type: "delta", section: "combined", text: "Partial" });
        init?.signal?.addEventListener("abort", () => controller.error(new Error("aborted")));
      }
    }));
    const store = await signedInStore();
    const sending = store.send("Hello");
    await settle();
    store.stop();
    await sending;
    expect(activeMessages(store.getState())[1]).toMatchObject({ status: "stopped", sections: [{ text: "Partial", status: "stopped" }] });
    expect(store.getState()).toMatchObject({ busy: false, error: "" });
  });

  it("refuses a question in a full chat", async () => {
    const store = await signedInStore();
    store.upsertConversation({ id: chatA, title: "Full", updatedAt: now, messages: Array.from({ length: 98 }, (_, index) => question(`m${index}`)) }, true);
    store.openConversation(chatA);
    await store.send("One more");
    expect(store.getState().error).toContain("demo limit");
    expect(calls.some((call) => call.route === "POST chat")).toBe(false);
  });
});

describe("changes to saved chats", () => {
  it("puts feedback back when the server refuses it", async () => {
    const store = await signedInStore();
    await store.send("Hello");
    const answer = activeMessages(store.getState())[1];
    routes["POST feedback"] = () => Response.json({ error: "Not now." }, { status: 500 });
    const saving = store.sendFeedback(answer.id, "not_helpful", "incomplete");
    expect(activeMessages(store.getState())[1]).toMatchObject({ feedback: "not_helpful", feedbackReason: "incomplete" });
    await saving;
    expect(activeMessages(store.getState())[1]?.feedback).toBeUndefined();
    expect(store.getState().error).toBe("Not now.");
  });

  it("puts a chat back when it could not be deleted", async () => {
    routes["GET conversations"] = () => Response.json({ available: true, conversations: [summary(chatA)] });
    const store = await signedInStore();
    routes[`DELETE conversations/${chatA}`] = () => Response.json({}, { status: 500 });
    const deleting = store.deleteConversation(chatA);
    expect(store.getState().conversations).toEqual([]);
    await deleting;
    expect(store.getState().conversations).toHaveLength(1);
  });

  it("closes a study group this person was removed from", async () => {
    routes["GET conversations"] = () => Response.json({ available: true, conversations: [summary(chatA, now, "group"), summary(chatB, now - 5)] });
    const store = await signedInStore();
    expect(store.getState().activeId).toBe(chatA);
    routes["GET conversations"] = () => Response.json({ available: true, conversations: [summary(chatB, now - 5)] });
    store.refresh();
    await settle();
    expect(store.getState().activeId).toBe(chatB);
    expect(store.getState().error).toContain("no longer have access");
  });

  it("offers chats the server does not know for import", async () => {
    const store = await signedInStore();
    store.upsertConversation({ id: chatA, title: "Local", updatedAt: now, messages: [question("m1")] });
    store.refresh();
    await settle();
    expect(store.getState().pendingImport.map((item) => item.id)).toEqual([chatA]);
    routes["POST conversations"] = () => Response.json({ imported: 1 });
    await store.importLocalChats();
    expect(store.getState().pendingImport).toEqual([]);
  });
});

// A reply the test sends later.
function held() {
  let release: (response: Response | Promise<Response>) => void = () => undefined;
  const reply = new Promise<Response>((resolve) => { release = resolve; });
  return { reply, release };
}
const refused = (status = 500) => Response.json({ error: "Refused for the first person." }, { status });
const list = (...conversations: ConversationSummary[]) => Response.json({ available: true, conversations, viewerId: "me" });
const page = (...messages: ReturnType<typeof cloudMessage>[]) => Response.json({ messages });
const ids = (store: ReturnType<typeof createStore>) => store.getState().conversations.map((item) => item.id);
const countOf = (route: string) => calls.filter((call) => call.route === route).length;

describe("a request that ends after the next person signed in", () => {
  type Store = ReturnType<typeof createStore>;
  const offline = () => Promise.reject<Response>(new Error("The first person was offline."));
  const answered = [cloudMessage("m1", "user", "Private"), cloudMessage("m2", "assistant", "")];
  const localChat = { id: "chat-local-0009", title: "Private local chat", updatedAt: now, messages: [question("p1", "Private")] };

  const cases: { name: string; route: string; start: (store: Store) => unknown; reply: () => Response | Promise<Response> }[] = [
    { name: "a failed delete", route: `DELETE conversations/${chatA}`, start: (store) => store.deleteConversation(chatA), reply: refused },
    { name: "a failed rename", route: `PATCH conversations/${chatA}`, start: (store) => store.renameConversation(chatA, "New name"), reply: refused },
    { name: "a failed clear, while listing", route: "GET conversations", start: (store) => store.clearHistory(), reply: refused },
    { name: "a failed clear, while deleting", route: `DELETE conversations/${chatA}`, start: (store) => store.clearHistory(), reply: refused },
    { name: "a failed import", route: "POST conversations", start: (store) => store.importLocalChats(), reply: refused },
    { name: "a finished import", route: "POST conversations", start: (store) => store.importLocalChats(), reply: () => Response.json({ imported: 1 }) },
    { name: "a skipped import", route: "POST conversations", start: (store) => store.importLocalChats(), reply: () => Response.json({ imported: 0 }) },
    { name: "the check after a skipped import", route: `GET conversations/${localChat.id}/messages`, start: (store) => store.importLocalChats(), reply: () => page() },
    { name: "a copy made before a question", route: "POST conversations", start: (store) => { store.openConversation(localChat.id); return store.send("Private question"); }, reply: refused },
    { name: "refused feedback", route: "POST feedback", start: (store) => store.sendFeedback("m2", "helpful"), reply: refused },
    { name: "a chat list", route: "GET conversations", start: (store) => store.refresh(), reply: () => list(summary(chatA)) },
    { name: "a failed health check", route: "GET health", start: (store) => store.refresh(), reply: offline },
    { name: "a health check", route: "GET health", start: (store) => store.refresh(), reply: () => Response.json({ webAvailable: false }) },
    { name: "a refused question", route: "POST chat", start: (store) => store.send("Private question"), reply: refused },
    { name: "a question sent with an expired session", route: "POST chat", start: (store) => store.send("Private question"), reply: () => refused(401) },
    { name: "an answer", route: "POST chat", start: (store) => store.send("Private question"), reply: () => stream(finished) }
  ];

  async function signInNext(store: Store) {
    storage.entries.clear();
    store.reset();
    routes = {
      "GET health": () => Response.json({ webAvailable: true }),
      // The same chat ID, so a change meant for the first person's chat would show.
      "GET conversations": () => list(summary(chatB), summary(chatA, now - 5)),
      [`GET conversations/${chatB}/messages`]: () => page(cloudMessage("b1", "user", "Mine"))
    };
    store.setSession({ token: "token-2", email: "next@example.com" });
    store.upsertConversation({ ...localChat, title: "Next local chat" });
    store.refresh();
    await settle();
    store.saveNow();
    return { state: store.getState(), saved: new Map(storage.entries) };
  }

  it.each(cases)("$name changes nothing", async ({ route, start, reply }) => {
    routes["GET conversations"] = () => list(summary(chatA));
    routes[`GET conversations/${chatA}/messages`] = () => page(...answered);
    routes["POST conversations"] = () => Response.json({ imported: 0 });
    const store = await signedInStore();
    store.upsertConversation(localChat);
    store.refresh();
    await settle();
    expect(store.getState().pendingImport).toHaveLength(1);
    const { reply: waiting, release } = held();
    routes[route] = () => waiting;
    const work = start(store);
    await settle();
    const before = await signInNext(store);
    expect(before.state.pendingImport).toHaveLength(1);
    const made = calls.length;
    release(reply());
    await work;
    await settle();
    store.saveNow();
    expect(store.getState()).toEqual(before.state);
    expect(storage.entries).toEqual(before.saved);
    expect(calls.slice(made)).toEqual([]);
  });

  it("messages and the check for a closed study group change nothing", async () => {
    routes["GET conversations"] = () => list(summary(chatA, now, "group"));
    const messages = held();
    const membership = held();
    routes[`GET conversations/${chatA}/messages`] = () => messages.reply;
    const store = await signedInStore();
    routes["GET conversations"] = () => membership.reply;
    messages.release(refused(404));
    await settle();
    await signInNext(store);
    routes[`GET conversations/${chatA}/messages`] = () => held().reply;
    store.openConversation(chatA);
    const before = store.getState();
    expect(before.messagesStatus).toBe("loading");
    membership.release(list());
    await settle();
    expect(store.getState()).toEqual(before);

    const late = held();
    routes[`GET conversations/${chatA}/messages`] = () => late.reply;
    store.openConversation(chatA);
    const again = await signInNext(store);
    late.release(page(...answered));
    await settle();
    expect(store.getState()).toEqual(again.state);
  });

  it("a long import or clear makes no further requests", async () => {
    const many = Array.from({ length: 8 }, (_, index) => `chat-many-000${index}`);
    for (const route of ["POST conversations", "DELETE conversations"]) {
      const waiting = held();
      routes["GET conversations"] = () => list();
      const store = await signedInStore();
      if (route.startsWith("POST")) many.forEach((id) => store.upsertConversation({ ...localChat, id }));
      else routes["GET conversations"] = () => list(...many.map((id) => summary(id)));
      store.refresh();
      await settle();
      routes["POST conversations"] = () => waiting.reply.then((response) => response.clone());
      for (const id of many) routes[`DELETE conversations/${id}`] = () => waiting.reply.then((response) => response.clone());
      const work = route.startsWith("POST") ? store.importLocalChats() : store.clearHistory();
      await settle();
      expect(calls.filter((call) => call.route.startsWith(route))).toHaveLength(5);
      const before = await signInNext(store);
      const made = calls.length;
      waiting.release(Response.json({ imported: 1 }));
      await work;
      await settle();
      expect(calls.slice(made)).toEqual([]);
      expect(store.getState()).toEqual(before.state);
      storage.entries.clear();
    }
  });

  it("an earlier connection error is forgotten", async () => {
    routes["GET health"] = offline;
    routes["GET conversations"] = offline;
    const store = await signedInStore();
    expect(store.getState().error).toBe("The first person was offline.");
    await signInNext(store);
    store.setError("The first person was offline.");
    store.refresh();
    await settle();
    expect(store.getState().error).toBe("The first person was offline.");
  });
});

describe("the Only books choice", () => {
  const sentWeb = () => calls.filter((call) => call.route === "POST chat").map((call) => (call.body as { includeWeb: boolean }).includeWeb);

  it("survives a chat that finishes loading after it was changed", async () => {
    routes["GET conversations"] = () => list(summary(chatA));
    routes[`GET conversations/${chatA}/messages`] = () => page(cloudMessage("m1", "user", "Hello"));
    await signedInStore();
    const { reply, release } = held();
    routes[`GET conversations/${chatA}/messages`] = () => reply;
    // The chat is on screen from the phone's copy while the server is asked.
    const store = await signedInStore();
    expect(store.getState().messagesStatus).toBe("ready");
    store.setIncludeWeb(false);
    release(page(cloudMessage("m1", "user", "Hello")));
    await settle();
    expect(store.getState().includeWeb).toBe(false);
    await store.send("Next");
    expect(sentWeb()).toEqual([false]);
  });

  it("survives in a chat that was just opened and is still loading", async () => {
    routes["GET conversations"] = () => list(summary(chatA), summary(chatB, now - 5));
    routes[`GET conversations/${chatA}/messages`] = () => page();
    const { reply, release } = held();
    routes[`GET conversations/${chatB}/messages`] = () => reply;
    const store = await signedInStore();
    store.openConversation(chatB);
    store.setIncludeWeb(false);
    release(page(cloudMessage("m1", "user", "Hello")));
    await settle();
    expect(store.getState()).toMatchObject({ messagesStatus: "ready", includeWeb: false });
  });

  it("keeps New case open when it is made there before the first list arrives", async () => {
    const { reply, release } = held();
    routes["GET conversations"] = () => reply;
    const store = createStore();
    store.setSession(person);
    store.setIncludeWeb(false);
    release(list(summary(chatA)));
    await settle();
    expect(store.getState()).toMatchObject({ activeId: null, includeWeb: false });
  });

  it("ends when the chat is left, and follows the last question again", async () => {
    routes["GET conversations"] = () => list(summary(chatA), summary(chatB, now - 5));
    routes[`GET conversations/${chatA}/messages`] = () => page({ ...cloudMessage("m1", "user", "Books"), includeWeb: false });
    routes[`GET conversations/${chatB}/messages`] = () => page({ ...cloudMessage("m2", "user", "Books"), includeWeb: false });
    const store = await signedInStore();
    expect(store.getState().includeWeb).toBe(false);
    store.setIncludeWeb(true);
    store.openConversation(chatB);
    await settle();
    expect(store.getState().includeWeb).toBe(false);
    store.openConversation(chatA);
    await settle();
    expect(store.getState().includeWeb).toBe(false);
  });
});

describe("the Only books choice after a question", () => {
  it("follows a newer question from another device", async () => {
    routes["GET conversations"] = () => list(summary(chatA));
    routes[`GET conversations/${chatA}/messages`] = () => page(cloudMessage("m1", "user", "Hello"));
    const store = await signedInStore();
    store.setIncludeWeb(false);
    await store.send("Next");
    const [, asked, answer] = activeMessages(store.getState());
    routes["GET conversations"] = () => list(summary(chatA, now + 10));
    routes[`GET conversations/${chatA}/messages`] = () => page(cloudMessage("m1", "user", "Hello"), { ...cloudMessage(asked.id, "user", "Next"), includeWeb: false }, cloudMessage(answer.id, "assistant", ""), cloudMessage("m9", "user", "With web"));
    store.refresh();
    await settle();
    expect(store.getState().includeWeb).toBe(true);
  });
});

describe("clearing history", () => {
  // Lists 50 chats at a time, as the server does.
  function account(size: number, refuse: (id: string) => boolean = () => false) {
    const kept = new Map(Array.from({ length: size }, (_, index) => [`chat-number-${index}`, summary(`chat-number-${index}`, now - index)]));
    let running = 0;
    const seen = { kept, most: 0 };
    routes["GET conversations"] = () => list(...[...kept.values()].slice(0, 50));
    for (const id of kept.keys()) {
      routes[`DELETE conversations/${id}`] = async () => {
        seen.most = Math.max(seen.most, ++running);
        await new Promise((resolve) => { setTimeout(resolve, 10); });
        running -= 1;
        if (refuse(id)) return refused();
        kept.delete(id);
        return Response.json({ ok: true });
      };
    }
    return seen;
  }
  async function clear(store: ReturnType<typeof createStore>) {
    const clearing = store.clearHistory();
    await vi.advanceTimersByTimeAsync(20_000);
    await clearing;
  }

  it("deletes every chat of the account, a few at a time", async () => {
    const server = account(120);
    const store = await signedInStore();
    const removed = vi.fn();
    store.onRemoved(removed);
    await clear(store);
    expect(server.kept.size).toBe(0);
    expect(server.most).toBeGreaterThan(1);
    expect(server.most).toBeLessThanOrEqual(5);
    expect(store.getState()).toMatchObject({ conversations: [], error: "", busy: false });
    expect(removed).toHaveBeenCalledWith("chat-number-0");
  });

  it("keeps chats the server did not delete and says so", async () => {
    const server = account(60, (id) => id === "chat-number-3" || id === "chat-number-55");
    const store = await signedInStore();
    const removed = vi.fn();
    store.onRemoved(removed);
    await clear(store);
    expect([...server.kept.keys()]).toEqual(["chat-number-3", "chat-number-55"]);
    expect(ids(store)).toEqual(["chat-number-3", "chat-number-55"]);
    expect(store.getState().error).toContain("could not be deleted");
    expect(removed).not.toHaveBeenCalledWith("chat-number-3");
    // Two rounds that deleted something, then one that did not.
    expect(countOf("DELETE conversations/chat-number-3")).toBeLessThanOrEqual(3);
  });

  it("can be stopped, and shows what is left", async () => {
    const server = account(20);
    const store = await signedInStore();
    const clearing = store.clearHistory();
    await vi.advanceTimersByTimeAsync(15);
    store.stop();
    await vi.advanceTimersByTimeAsync(1000);
    await clearing;
    expect(server.kept.size).toBe(10);
    expect(ids(store)).toEqual([...server.kept.keys()]);
    expect(store.getState()).toMatchObject({ busy: false, error: expect.stringContaining("could not be deleted") });
  });

  it("keeps the chats when the account cannot be reached, except those only on this phone", async () => {
    account(2);
    const store = await signedInStore();
    store.upsertConversation({ id: chatA, title: "Local", updatedAt: now, messages: [question("m1")] });
    store.refresh();
    await settle();
    routes = {};
    await clear(store);
    expect(ids(store)).toEqual(["chat-number-0", "chat-number-1"]);
    expect(store.getState().error).toContain("could not be deleted");
  });

  it("gives up after a number of rounds", async () => {
    let next = 0;
    account(0);
    const store = await signedInStore();
    routes["GET conversations"] = () => {
      const id = `chat-endless-${++next}`;
      routes[`DELETE conversations/${id}`] = () => Response.json({ ok: true });
      return list(summary(id));
    };
    await clear(store);
    expect(next).toBeLessThanOrEqual(50);
    expect(store.getState()).toMatchObject({ busy: false, error: expect.stringContaining("could not be deleted") });
  });

  it("does not let an older list bring the chats back", async () => {
    account(2);
    const store = await signedInStore();
    const { reply, release } = held();
    const current = routes["GET conversations"];
    routes["GET conversations"] = () => reply;
    store.refresh();
    routes["GET conversations"] = current;
    await clear(store);
    release(list(summary(chatA)));
    await settle();
    expect(ids(store)).toEqual([]);
  });
});

describe("a chat that exists only on this phone", () => {
  type Import = { conversations: { id: string; messages: { id: string }[] }[] };
  const earlier = [question("m1", "Earlier")];
  const local = (id = chatA) => ({ id, title: "Local", updatedAt: now, messages: earlier });

  // Stores chats the way the server does: an import skips the chats it already has, and a question creates its chat.
  function server(accepts: (id: string) => boolean = () => true) {
    const stored = new Map<string, ReturnType<typeof cloudMessage>[]>();
    routes["GET conversations"] = () => list(...[...stored.keys()].map((id) => summary(id)));
    routes["POST conversations"] = (init) => {
      const fresh = (JSON.parse(String(init?.body)) as Import).conversations.filter((item) => accepts(item.id) && !stored.has(item.id));
      fresh.forEach((item) => stored.set(item.id, item.messages.map((message) => cloudMessage(message.id, "user", "Earlier"))));
      return Response.json({ imported: fresh.length });
    };
    routes["POST chat"] = (init) => {
      const { conversationId, userMessageId, messageId } = JSON.parse(String(init?.body)) as Record<string, string>;
      stored.set(conversationId, [...(stored.get(conversationId) ?? []), cloudMessage(userMessageId, "user", "Next"), cloudMessage(messageId, "assistant", "")]);
      return stream(finished);
    };
    for (const id of [chatA, chatB]) routes[`GET conversations/${id}/messages`] = () => { const found = stored.get(id); return found ? page(...found) : refused(404); };
    return stored;
  }
  async function openLocal() {
    const store = await signedInStore();
    store.upsertConversation(local());
    store.refresh();
    await settle();
    store.openConversation(chatA);
    return store;
  }

  it("is copied to the account before a question is added, so a restart keeps every message", async () => {
    server();
    const store = await openLocal();
    store.setDraft("Next");
    await store.send();
    expect(calls.filter((call) => call.route.startsWith("POST")).map((call) => call.route)).toEqual(["POST conversations", "POST chat"]);
    expect(store.getState().pendingImport).toEqual([]);
    store.saveNow();
    const restarted = await signedInStore();
    expect(activeMessages(restarted.getState()).map((message) => message.text)).toEqual(["Earlier", "Next", ""]);
  });

  it("gets no question when the copy fails, and the text stays in the composer", async () => {
    server();
    routes["POST conversations"] = () => refused();
    const store = await openLocal();
    store.setDraft("Next");
    await store.send();
    expect(countOf("POST chat")).toBe(0);
    expect(activeDraft(store.getState())).toBe("Next");
    expect(activeMessages(store.getState())).toHaveLength(1);
    expect(store.getState()).toMatchObject({ busy: false, error: expect.stringContaining("not sent") });
  });

  it("can be stopped while it is being copied", async () => {
    server();
    const { reply, release } = held();
    routes["POST conversations"] = () => reply;
    const store = await openLocal();
    store.setDraft("Next");
    const sending = store.send();
    expect(store.getState().busy).toBe(true);
    store.stop();
    release(Response.json({ imported: 1 }));
    await sending;
    expect(countOf("POST chat")).toBe(0);
    expect(activeDraft(store.getState())).toBe("Next");
    expect(store.getState()).toMatchObject({ busy: false, error: "" });
  });

  it("gets no question when it was removed while being copied", async () => {
    server();
    const { reply, release } = held();
    routes["POST conversations"] = () => reply;
    const store = await openLocal();
    const sending = store.send("Next");
    store.dropConversation(chatA);
    release(Response.json({ imported: 1 }));
    await sending;
    expect(countOf("POST chat")).toBe(0);
    expect(store.getState()).toMatchObject({ busy: false, conversations: [] });
  });

  it("is checked before the first list has arrived", async () => {
    server();
    storage.set(historyKey, JSON.stringify({ version: 1, conversations: [{ ...local(), messages: [] }] }));
    storage.set(`${historyKey}:${chatA}`, JSON.stringify({ version: 1, conversations: [local()] }));
    const current = routes["GET conversations"];
    routes["GET conversations"] = () => refused();
    const store = await signedInStore();
    routes["GET conversations"] = current;
    await store.send("Next");
    expect(calls.filter((call) => call.route.startsWith("POST")).map((call) => call.route)).toEqual(["POST conversations", "POST chat"]);
  });

  it("is not copied when the server keeps no chats", async () => {
    server();
    routes["GET conversations"] = () => Response.json({ available: false, conversations: [] });
    const store = await openLocal();
    await store.send("Next");
    expect(countOf("POST conversations")).toBe(0);
    expect(countOf("POST chat")).toBe(1);
  });

  it("accepts questions when an earlier copy did arrive", async () => {
    const stored = server();
    const store = await openLocal();
    stored.set(chatA, [cloudMessage("m1", "user", "Earlier")]);
    await store.send("Next");
    expect(stored.get(chatA)).toHaveLength(3);
  });

  it("stays offered for import when the server skipped it", async () => {
    server((id) => id !== chatB);
    const store = await signedInStore();
    store.upsertConversation(local());
    store.upsertConversation(local(chatB));
    store.refresh();
    await settle();
    await store.importLocalChats();
    expect(store.getState().pendingImport.map((item) => item.id)).toEqual([chatB]);
    expect(store.getState().error).toContain("Could not sync");
  });
});

describe("chats that changed or cannot be loaded", () => {
  it("asks again when the chat changed while it was loading", async () => {
    routes["GET conversations"] = () => list(summary(chatA));
    const { reply, release } = held();
    routes[`GET conversations/${chatA}/messages`] = () => reply;
    const store = await signedInStore();
    routes["GET conversations"] = () => list(summary(chatA, now + 10));
    routes[`GET conversations/${chatA}/messages`] = () => page(cloudMessage("m1", "user", "Newer"));
    store.refresh();
    await settle();
    release(page(cloudMessage("m1", "user", "Older")));
    await settle();
    expect(activeMessages(store.getState()).map((message) => message.text)).toEqual(["Newer"]);
  });

  it("puts a chat back only once when the list returned it before its delete failed", async () => {
    routes["GET conversations"] = () => list(summary(chatA));
    const store = await signedInStore();
    const { reply, release } = held();
    routes[`DELETE conversations/${chatA}`] = () => reply;
    const deleting = store.deleteConversation(chatA);
    store.refresh();
    await settle();
    release(refused());
    await deleting;
    expect(ids(store)).toEqual([chatA]);
  });

  it("loads an open chat again when another device added to it", async () => {
    routes["GET conversations"] = () => list(summary(chatA, now));
    routes[`GET conversations/${chatA}/messages`] = () => page(cloudMessage("m1", "user", "First"));
    const store = await signedInStore();
    store.refresh();
    await settle();
    expect(countOf(`GET conversations/${chatA}/messages`)).toBe(1);
    routes["GET conversations"] = () => list(summary(chatA, now + 10));
    routes[`GET conversations/${chatA}/messages`] = () => page(cloudMessage("m1", "user", "First"), cloudMessage("m2", "user", "From the web"));
    store.refresh();
    await settle();
    expect(activeMessages(store.getState()).map((message) => message.text)).toEqual(["First", "From the web"]);
  });

  it("ends in a failure when a chat is opened after the list failed, and Try again loads it", async () => {
    const saved = (id: string, updatedAt: number) => ({ id, title: id, updatedAt, messages: [] });
    storage.set(historyKey, JSON.stringify({ version: 1, conversations: [saved(chatA, now), saved(chatB, now - 5)] }));
    routes["GET conversations"] = () => refused();
    const store = await signedInStore();
    store.openConversation(chatB);
    await settle();
    expect(store.getState().messagesStatus).toBe("failed");
    routes["GET conversations"] = () => list(summary(chatA), summary(chatB, now - 5));
    routes[`GET conversations/${chatB}/messages`] = () => page(cloudMessage("m1", "user", "Loaded"));
    store.refresh();
    await settle();
    expect(activeMessages(store.getState())[0]?.text).toBe("Loaded");
  });

  it("says that a linked chat was not found", async () => {
    routes["GET conversations"] = () => list(summary(chatA));
    routes[`GET conversations/${chatA}/messages`] = () => page(cloudMessage("m1", "user", "Hello"));
    const store = await signedInStore();
    store.openConversation("chat-unknown-1");
    expect(store.getState().messagesStatus).toBe("loading");
    await settle();
    expect(store.getState()).toMatchObject({ activeId: chatA, messagesStatus: "ready", error: expect.stringContaining("could not be found") });
  });

  it("opens a linked chat that is too old for this phone's list", async () => {
    const many = Array.from({ length: 40 }, (_, index) => summary(`chat-number-${index}`, now - index));
    routes["GET conversations"] = () => list(...many);
    routes["GET conversations/chat-number-39/messages"] = () => page(cloudMessage("m1", "user", "Old"));
    const store = await signedInStore();
    store.openConversation("chat-number-39");
    await settle();
    expect(activeMessages(store.getState())[0]?.text).toBe("Old");
    expect(store.getState().conversations).toHaveLength(30);
  });

  it("loads the chat after work that started while it was loading", async () => {
    routes["GET conversations"] = () => list(summary(chatA));
    const { reply, release } = held();
    routes[`GET conversations/${chatA}/messages`] = () => reply;
    const store = await signedInStore();
    const end = store.beginWork("document-1", () => undefined);
    release(page(cloudMessage("m1", "user", "Hello")));
    await settle();
    routes[`GET conversations/${chatA}/messages`] = () => page(cloudMessage("m1", "user", "Hello"));
    end();
    await settle();
    expect(store.getState().messagesStatus).toBe("ready");
  });
});

describe("mergeServerMessages", () => {
  it("keeps unchanged messages as they are", () => {
    const local = [question("a"), question("b")];
    expect(mergeServerMessages(local, [question("a"), question("b")])).toBe(local);
  });

  it("takes the server's copy of a changed message", () => {
    const [a, b] = mergeServerMessages([question("a"), question("b", "Old")], [question("a"), question("b", "New")]);
    expect([a.text, b.text]).toEqual(["Question", "New"]);
  });

  it("keeps a question that never reached the server", () => {
    expect(mergeServerMessages([question("a"), question("unsent")], [question("a")]).map((message) => message.id)).toEqual(["a", "unsent"]);
  });
});

describe("createEventBatcher", () => {
  it("joins text of one section and applies it once per interval", async () => {
    const apply = vi.fn();
    const batch = createEventBatcher(apply);
    batch.push({ type: "delta", section: "combined", text: "a" });
    batch.push({ type: "delta", section: "combined", text: "b" });
    expect(apply).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(batchMs);
    expect(apply.mock.calls).toEqual([[[{ type: "delta", section: "combined", text: "ab" }]]]);
  });

  it("applies what is waiting when flushed, and nothing twice", async () => {
    const apply = vi.fn();
    const batch = createEventBatcher(apply);
    batch.push({ type: "done" });
    batch.flush();
    await vi.advanceTimersByTimeAsync(batchMs * 2);
    expect(apply).toHaveBeenCalledTimes(1);
  });
});

describe("appendToDraft", () => {
  it("adds a line after existing text and stays within the limit", () => {
    expect(appendToDraft("Hello  ", "BMI: 22")).toBe("Hello\nBMI: 22");
    expect(appendToDraft("  ", "BMI: 22")).toBe("BMI: 22");
    expect(appendToDraft("a".repeat(1999), "bcd")).toHaveLength(2000);
  });
});

describe("a renewed session", () => {
  it("refreshes the list, because requests with the old token may have been refused", async () => {
    const store = await signedInStore();
    const listed = () => calls.filter(({ route }) => route === "GET conversations").length;
    const before = listed();
    store.setSession({ ...person });
    await settle();
    expect(listed()).toBe(before);
    store.setSession({ ...person, token: "token-2" });
    await settle();
    expect(listed()).toBe(before + 1);
  });
});
