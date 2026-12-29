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
