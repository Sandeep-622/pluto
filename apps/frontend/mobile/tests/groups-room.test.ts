import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApi } from "@pluto/shared/api";
import type { ChatEvent, CloudMessage, RoomRealtimeEvent } from "@pluto/shared/contract";
import type { Conversation } from "@pluto/shared/history";
import { activeDraft, activeMessages } from "../src/conversations/state";
import { createConversationStore } from "../src/conversations/store";
import { createAccount } from "../src/groups/account";
import { createCalcSaves, saveDelayMs } from "../src/groups/calc-saves";
import { createRoomLive } from "../src/groups/room-live";
import { createRoomSender } from "../src/groups/room-send";

const room = "room-aaaa-0001";
const now = 1_800_000_000_000;
const token = "token-1";

class FakeSocket {
  static opened: FakeSocket[] = [];
  closed = false;
  private listeners: Record<string, ((event: { data?: string }) => void)[]> = {};
  constructor(readonly url: string) { FakeSocket.opened.push(this); }
  addEventListener(type: string, listener: (event: { data?: string }) => void) { (this.listeners[type] ??= []).push(listener); }
  send() {}
  close() { this.closed = true; }
  emit(type: string, data?: unknown) { this.listeners[type]?.forEach((listener) => listener({ data: data === undefined ? undefined : JSON.stringify(data) })); }
  receive(event: RoomRealtimeEvent) { this.emit("message", { type: "message", group: "g", data: event }); }
}
const socket = () => FakeSocket.opened[FakeSocket.opened.length - 1];

const cloud = (id: string, seq: string, extra: Partial<CloudMessage> = {}): CloudMessage =>
  ({ id, seq, role: "user", senderType: "user", senderId: "other", senderName: "Asha", text: `Text ${id}`, includeWeb: true, sections: [], status: "complete", createdAt: now, ...extra });
const calc = (weight: string, updatedAt: number, updatedBy = "other") =>
  cloud("tool", "2", { calc: { toolId: "bmi", state: { weight }, result: null, updatedBy, updatedAt } });

type Reply = Response | Promise<Response>;
let routes: Record<string, (body: Record<string, unknown>) => Reply>;
let calls: { route: string; body: Record<string, unknown> }[];
let serverMessages: CloudMessage[];
let isMember: boolean;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const settle = () => vi.advanceTimersByTimeAsync(50);

// A reply the test sends later, holding what the server had when it was asked.
function held() {
  let release: (response: Response) => void = () => undefined;
  const reply = new Promise<Response>((resolve) => { release = resolve; });
  return { reply, release };
}

async function openRoom() {
  let next = 0;
  const entries = new Map<string, string>();
  const store = createConversationStore({
    storage: { get: (key) => entries.get(key) ?? null, set: (key, value) => { entries.set(key, value); return true; }, remove: (key) => void entries.delete(key) },
    newId: () => `chat-${++next}`, sessionId: () => "session-1", now: () => now
  });
  store.setSession({ token, email: "doc@example.com" });
  await settle();
  const onMembersChanged = vi.fn();
  const account = createAccount();
  account.set({ email: "doc@example.com", token, name: "Doc" });
  const live = createRoomLive({ store, account, onMembersChanged });
  const sender = createRoomSender({ store, live, account, newId: () => `sent-${++next}`, sessionId: () => "session-1" });
  const saves = createCalcSaves({ account, onSaved: live.add, onError: (_id, error) => store.setError(error) });
  live.open(room);
  await settle();
  const texts = () => activeMessages(store.getState()).map((message) => message.id);
  return { store, live, sender, saves, texts, onMembersChanged };
}

beforeEach(() => {
  vi.useFakeTimers({ now });
  vi.stubGlobal("WebSocket", FakeSocket);
  FakeSocket.opened = [];
  calls = [];
  serverMessages = [cloud("a", "1")];
  isMember = true;
  routes = {
    "GET health": () => json({ webAvailable: true }),
    "GET conversations": () => json({ available: true, viewerId: "me", conversations: isMember ? [{ id: room, type: "group", title: "Renal", role: "owner", createdAt: now, updatedAt: now, memberCount: 2 }] : [] }),
    [`GET conversations/${room}/messages`]: () => isMember ? json({ messages: serverMessages }) : json({ error: "Not found." }, 404),
    "POST realtime/negotiate": () => json({ enabled: true, url: "ws://localhost/live", group: "g", expiresAt: now })
  };
  configureApi({
    baseUrl: "http://localhost:7071",
    fetch: async (url, init) => {
      const route = `${init?.method ?? "GET"} ${new URL(url).pathname.replace("/api/", "")}`;
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
      calls.push({ route, body });
      const reply = routes[route];
      if (!reply) throw new Error(`Unexpected request: ${route}`);
      return reply(body);
    }
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("live updates", () => {
  it("loads the list again when connected, so nothing sent in between is lost", async () => {
    const { texts } = await openRoom();
    serverMessages = [cloud("a", "1"), cloud("between", "2")];
    socket().emit("open");
    await settle();
    expect(texts()).toEqual(["a", "between"]);
  });

  it("keeps a message that arrives while an older list is on its way", async () => {
    const { texts } = await openRoom();
    const list = held();
    routes[`GET conversations/${room}/messages`] = () => list.reply;
    socket().emit("open");
    socket().receive({ type: "message.created", roomId: room, message: cloud("live", "2") });
    await settle();
    expect(texts()).toEqual(["a", "live"]);
    list.release(json({ messages: [cloud("a", "1")] }));
    await settle();
    expect(texts()).toEqual(["a", "live"]);
  });

  it("does not bring back a message deleted while an older list is on its way", async () => {
    serverMessages = [cloud("a", "1"), calc("70", 100)];
    const { texts } = await openRoom();
    const list = held();
    routes[`GET conversations/${room}/messages`] = () => list.reply;
    socket().emit("open");
    socket().receive({ type: "message.deleted", roomId: room, messageId: "tool" });
    list.release(json({ messages: serverMessages }));
    await settle();
    expect(texts()).toEqual(["a"]);
  });

  it("closes and reopens with a fresh list, as when the app was in the background", async () => {
    const { live, texts } = await openRoom();
    socket().emit("open");
    await settle();
    const first = socket();
    live.close();
    expect(first.closed).toBe(true);
    first.receive({ type: "message.created", roomId: room, message: cloud("late", "2") });
    expect(texts()).toEqual(["a"]);
    serverMessages = [cloud("a", "1"), cloud("missed", "3")];
    live.open(room);
    await settle();
    socket().emit("open");
    await settle();
    expect(FakeSocket.opened).toHaveLength(2);
    expect(texts()).toEqual(["a", "missed"]);
  });

  it("tries again when the network is not back yet", async () => {
    const { live } = await openRoom();
    live.close();
    FakeSocket.opened = [];
    const { "POST realtime/negotiate": negotiate, [`GET conversations/${room}/messages`]: list } = routes;
    routes["POST realtime/negotiate"] = () => { throw new Error("offline"); };
    routes[`GET conversations/${room}/messages`] = () => { throw new Error("offline"); };
    live.open(room);
    await settle();
    expect(FakeSocket.opened).toHaveLength(0);
    Object.assign(routes, { "POST realtime/negotiate": negotiate, [`GET conversations/${room}/messages`]: list });
    await vi.advanceTimersByTimeAsync(2100);
    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("tries again after a server error, though the list loads", async () => {
    const { "POST realtime/negotiate": negotiate } = routes;
    routes["POST realtime/negotiate"] = () => json({ error: "Busy." }, 503);
    await openRoom();
    expect(FakeSocket.opened).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2100);
    expect(calls.filter((call) => call.route === "POST realtime/negotiate")).toHaveLength(2);
    routes["POST realtime/negotiate"] = negotiate;
    await vi.advanceTimersByTimeAsync(5100);
    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("gives up after three more tries", async () => {
    routes["POST realtime/negotiate"] = () => json({ error: "Busy." }, 503);
    await openRoom();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls.filter((call) => call.route === "POST realtime/negotiate")).toHaveLength(4);
  });

  it("asks only once when the server has no live updates", async () => {
    routes["POST realtime/negotiate"] = () => json({ enabled: false });
    await openRoom();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls.filter((call) => call.route === "POST realtime/negotiate")).toHaveLength(1);
  });

  it("closes the group for someone who was removed, but not when the network fails", async () => {
    const { live, store } = await openRoom();
    const { "GET conversations": list } = routes;
    routes["GET conversations"] = () => { throw new Error("offline"); };
    routes[`GET conversations/${room}/messages`] = () => { throw new Error("offline"); };
    await live.refetch();
    expect(store.getState().activeId).toBe(room);
    routes["GET conversations"] = list;
    isMember = false;
    await live.refetch();
    expect(store.getState()).toMatchObject({ activeId: null, conversations: [], error: "You no longer have access to this study group." });
  });
});

describe("Medeula's answers", () => {
  const sections = [{ kind: "combined" as const, text: "Iron is low.", sources: [], status: "complete" as const }];
  const placeholder = cloud("bot", "2", { role: "assistant", senderType: "assistant", senderId: "medeula", text: "", status: "loading" });
  const finished: CloudMessage = { ...placeholder, sections, status: "complete" };
  const done: RoomRealtimeEvent = { type: "bot.done", roomId: room, messageId: "bot", sections, status: "complete" };
  const listRoute = `GET conversations/${room}/messages`;

  it("stay finished when the first, older list arrives last", async () => {
    const first = held();
    routes[listRoute] = () => first.reply;
    const { store } = await openRoom();
    routes[listRoute] = () => json({ messages: [cloud("a", "1"), finished] });
    socket().emit("open");
    await settle();
    expect(activeMessages(store.getState())[1].status).toBe("complete");
    first.release(json({ messages: [cloud("a", "1"), placeholder] }));
    await settle();
    expect(activeMessages(store.getState())[1]).toMatchObject({ status: "complete", sections: [{ text: "Iron is low." }] });
  });

  it("are finished when the end arrives before the beginning", async () => {
    const { store } = await openRoom();
    socket().receive(done);
    socket().receive({ type: "message.created", roomId: room, message: placeholder });
    expect(activeMessages(store.getState())[1]).toMatchObject({ id: "bot", status: "complete", sections: [{ text: "Iron is low." }] });
  });

  it("are finished when the end arrives before an older list with the beginning", async () => {
    const { store } = await openRoom();
    const list = held();
    routes[listRoute] = () => list.reply;
    socket().emit("open");
    socket().receive(done);
    list.release(json({ messages: [cloud("a", "1"), placeholder] }));
    await settle();
    expect(activeMessages(store.getState())[1]).toMatchObject({ id: "bot", status: "complete" });
  });
});

describe("sending", () => {
  it("shows a message at once, and once only", async () => {
    const { sender, texts } = await openRoom();
    const reply = held();
    routes[`POST rooms/${room}/messages`] = () => reply.reply;
    void sender.send("Hello");
    await settle();
    const id = texts()[1];
    socket().receive({ type: "message.created", roomId: room, message: cloud(id, "2", { senderId: "me", text: "Hello" }) });
    reply.release(json({ message: cloud(id, "2", { senderId: "me", text: "Hello" }), shouldInvokeBot: false }));
    await settle();
    expect(texts()).toEqual(["a", id]);
  });

  it("sends only members picked from the list whose name is still there", async () => {
    const { sender, store } = await openRoom();
    routes[`POST rooms/${room}/messages`] = ({ clientMessageId }) => json({ message: cloud(String(clientMessageId), "2"), shouldInvokeBot: false });
    sender.pickMention({ userId: "asha", label: "Asha Menon" });
    sender.pickMention({ userId: "vikram", label: "Vikram Singh" });
    await sender.send("@Asha Menon and @Priya Nair, look");
    expect(calls.at(-1)?.body.mentions).toEqual(["asha"]);
    expect(store.getState().busy).toBe(false);
    await sender.send("@Asha Menon again, typed by hand");
    expect(calls.at(-1)?.body.mentions).toBeUndefined();
  });

  it("puts an unsent message back in the composer and reuses its ID", async () => {
    const { sender, store, texts } = await openRoom();
    routes[`POST rooms/${room}/messages`] = () => { throw new Error("offline"); };
    await sender.send("Hello");
    expect(texts()).toEqual(["a"]);
    expect(activeDraft(store.getState())).toBe("Hello");
    expect(store.getState().error).not.toBe("");
    const first = calls.at(-1)?.body.clientMessageId;
    routes[`POST rooms/${room}/messages`] = ({ clientMessageId }) => json({ message: cloud(String(clientMessageId), "2"), shouldInvokeBot: false });
    await sender.send("Hello");
    expect(calls.at(-1)?.body.clientMessageId).toBe(first);
    expect(texts()).toEqual(["a", first]);
  });

  it("reuses the ID after a server error, which can hide a stored message", async () => {
    const { sender } = await openRoom();
    routes[`POST rooms/${room}/messages`] = () => json({ error: "Gateway timeout." }, 504);
    await sender.send("Hello");
    await sender.send("Hello");
    const [first, second] = calls.filter((call) => call.route === `POST rooms/${room}/messages`).map((call) => call.body.clientMessageId);
    expect(second).toBe(first);
  });

  it("stops at 98 messages", async () => {
    serverMessages = Array.from({ length: 98 }, (_, index) => cloud(`m${index}`, String(index).padStart(3, "0")));
    const { sender, store } = await openRoom();
    await sender.send("One more");
    expect(store.getState().error).toContain("demo limit");
    expect(calls.some((call) => call.route.endsWith("/messages") && call.route.startsWith("POST"))).toBe(false);
  });

  it("streams Medeula's answer without mixing in the live copies of it", async () => {
    const { sender, store, texts } = await openRoom();
    socket().emit("open");
    await settle();
    routes[`POST rooms/${room}/messages`] = ({ clientMessageId }) => json({ message: cloud(String(clientMessageId), "2", { senderId: "me" }), shouldInvokeBot: true });
    let push: (event: ChatEvent) => void = () => undefined;
    let end: () => void = () => undefined;
    routes[`POST rooms/${room}/ask`] = () => new Response(new ReadableStream({
      start(controller) {
        push = (event) => controller.enqueue(new TextEncoder().encode(`${JSON.stringify(event)}\n`));
        end = () => controller.close();
      }
    }));
    const sending = sender.send("@medeula explain");
    await settle();
    const answerId = texts()[2];
    socket().receive({ type: "message.created", roomId: room, message: cloud(answerId, "3", { role: "assistant", senderType: "assistant", senderId: "medeula", text: "", status: "loading" }) });
    push({ type: "start", section: "combined" });
    push({ type: "delta", section: "combined", text: "Iron " });
    await vi.advanceTimersByTimeAsync(200);
    socket().receive({ type: "bot.delta", roomId: room, messageId: answerId, sections: [{ kind: "combined", text: "Iron is low.", sources: [], status: "loading" }] });
    push({ type: "delta", section: "combined", text: "is low." });
    push({ type: "section-done", section: "combined" });
    push({ type: "done" });
    end();
    await vi.advanceTimersByTimeAsync(200);
    await sending;
    const answer = activeMessages(store.getState())[2];
    expect(answer).toMatchObject({ id: answerId, seq: "3", status: "complete" });
    expect(answer.sections[0].text).toBe("Iron is low.");
    expect(store.getState().busy).toBe(false);
  });
});

describe("stopping while the message is being sent", () => {
  const question = "@medeula explain";
  const sendRoute = `POST rooms/${room}/messages`;
  const posts = () => calls.filter((call) => call.route === sendRoute).map((call) => call.body.clientMessageId);
  const asks = () => calls.filter((call) => call.route === `POST rooms/${room}/ask`);

  async function stopped() {
    const opened = await openRoom();
    routes[`POST rooms/${room}/ask`] = () => new Response(['{"type":"start","section":"combined"}', '{"type":"section-done","section":"combined"}', '{"type":"done"}', ""].join("\n"));
    const reply = held();
    routes[sendRoute] = () => reply.reply;
    void opened.sender.send(question);
    await settle();
    const id = String(posts()[0]);
    opened.store.stop();
    const arrived = () => json({ message: cloud(id, "2", { senderId: "me", text: question }), shouldInvokeBot: true });
    return { ...opened, id, reply, arrived };
  }

  it("unlocks the composer at once, with the text back in it", async () => {
    const { store, texts } = await stopped();
    expect(store.getState()).toMatchObject({ busy: false, error: "" });
    expect(activeDraft(store.getState())).toBe(question);
    expect(texts()).toEqual(["a"]);
  });

  it("never asks Medeula, and shows a message that arrived after all once", async () => {
    const { store, texts, reply, arrived, id } = await stopped();
    reply.release(arrived());
    await settle();
    expect(asks()).toEqual([]);
    expect(texts()).toEqual(["a", id]);
    expect(activeDraft(store.getState())).toBe("");
  });

  it("keeps a message that a live event already confirmed", async () => {
    const opened = await openRoom();
    routes[sendRoute] = () => held().reply;
    void opened.sender.send(question);
    await settle();
    const id = String(posts()[0]);
    socket().receive({ type: "message.created", roomId: room, message: cloud(id, "2", { senderId: "me", text: question }) });
    opened.store.stop();
    expect(opened.store.getState().busy).toBe(false);
    expect(opened.texts()).toEqual(["a", id]);
    expect(activeDraft(opened.store.getState())).toBe("");
  });

  it("leaves what was typed meanwhile", async () => {
    const { store, reply, arrived } = await stopped();
    store.setDraft("Something else");
    reply.release(arrived());
    await settle();
    expect(activeDraft(store.getState())).toBe("Something else");
  });

  it("does not store the message twice when it is sent again before the first reply", async () => {
    const { sender, store, texts, reply, arrived, id } = await stopped();
    void sender.send(question);
    await settle();
    expect(posts()).toEqual([id]);
    expect(store.getState().busy).toBe(true);
    reply.release(arrived());
    await settle();
    expect(asks()).toHaveLength(1);
    expect(texts().slice(0, 2)).toEqual(["a", id]);
    expect(texts()).toHaveLength(3);
    expect(store.getState().busy).toBe(false);
  });

  it("keeps a confirmed message in the group when the second try is stopped as well", async () => {
    const { sender, store, texts, id, arrived, reply } = await stopped();
    const { message } = await arrived().json() as { message: CloudMessage };
    socket().receive({ type: "message.created", roomId: room, message });
    void sender.send(question);
    await settle();
    store.stop();
    expect(texts()).toEqual(["a", id]);
    reply.release(arrived());
    await settle();
    expect(texts()).toEqual(["a", id]);
    expect(asks()).toEqual([]);
  });

  it("asks the server again when the reply came while another chat was open", async () => {
    const { sender, store, reply, arrived, id } = await stopped();
    store.newCase();
    reply.release(arrived());
    await settle();
    store.openConversation(room);
    routes[sendRoute] = arrived;
    await sender.send(question);
    expect(posts()).toEqual([id, id]);
  });

  it("reuses the ID when it is sent again after the first try was lost", async () => {
    const { sender, reply, id, store } = await stopped();
    reply.release(json({ error: "Down." }, 503));
    await settle();
    expect(store.getState().error).toBe("");
    routes[sendRoute] = ({ clientMessageId }) => json({ message: cloud(String(clientMessageId), "2", { senderId: "me" }), shouldInvokeBot: false });
    await sender.send(question);
    expect(posts()).toEqual([id, id]);
  });
});

describe("shared calculators", () => {
  const patch = `PATCH rooms/${room}/messages/tool`;
  const patches = () => calls.filter((call) => call.route === patch).map((call) => call.body.state);
  const draft = (weight: string) => ({ state: { weight }, result: null });

  async function openCalculator() {
    serverMessages = [cloud("a", "1"), calc("50", 100)];
    let at = 200;
    routes[patch] = ({ state }) => json({ message: calc((state as { weight: string }).weight, ++at, "me") });
    const opened = await openRoom();
    const message = () => activeMessages(opened.store.getState())[1];
    const shown = () => (opened.saves.drafts.get().tool ?? message().calc).state.weight;
    const type = (weight: string) => opened.saves.change(room, message(), draft(weight));
    return { ...opened, message, shown, type };
  }

  it("saves once, 700 ms after the last change", async () => {
    const { type, shown, saves } = await openCalculator();
    type("7");
    await vi.advanceTimersByTimeAsync(saveDelayMs - 100);
    type("70");
    await vi.advanceTimersByTimeAsync(saveDelayMs - 100);
    expect(patches()).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(patches()).toEqual([{ weight: "70" }]);
    expect(shown()).toBe("70");
    expect(saves.drafts.get()).toEqual({});
  });

  it("sends nothing when the inputs did not change", async () => {
    const { type } = await openCalculator();
    type("50");
    await vi.advanceTimersByTimeAsync(1000);
    expect(patches()).toEqual([]);
  });

  it("keeps what is being typed when an echo or another member's change arrives", async () => {
    const { type, shown } = await openCalculator();
    type("7");
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    type("70");
    socket().receive({ type: "message.updated", roomId: room, message: calc("7", 201, "me") });
    expect(shown()).toBe("70");
    socket().receive({ type: "message.updated", roomId: room, message: calc("99", 202) });
    expect(shown()).toBe("70");
    await vi.advanceTimersByTimeAsync(1000);
    expect(patches()).toEqual([{ weight: "7" }, { weight: "70" }]);
    expect(shown()).toBe("70");
  });

  it("shows another member's change when nobody types here", async () => {
    const { shown } = await openCalculator();
    socket().receive({ type: "message.updated", roomId: room, message: calc("99", 201) });
    expect(shown()).toBe("99");
  });

  it("never has two saves of one calculator on the way", async () => {
    const { type, shown } = await openCalculator();
    const first = held();
    const { [patch]: save } = routes;
    routes[patch] = () => first.reply;
    type("7");
    await vi.advanceTimersByTimeAsync(saveDelayMs);
    type("70");
    await vi.advanceTimersByTimeAsync(2000);
    expect(patches()).toEqual([{ weight: "7" }]);
    routes[patch] = save;
    first.release(json({ message: calc("7", 201, "me") }));
    await settle();
    expect(patches()).toEqual([{ weight: "7" }, { weight: "70" }]);
    expect(shown()).toBe("70");
  });

  it("sends waiting changes at once when the group closes or the person signs out", async () => {
    const { type, saves } = await openCalculator();
    type("70");
    saves.reset();
    await settle();
    expect(patches()).toEqual([{ weight: "70" }]);
    expect(saves.drafts.get()).toEqual({});
  });

  it("keeps a change that could not be saved, and sends it later", async () => {
    const { type, shown, saves, store } = await openCalculator();
    const { [patch]: save } = routes;
    routes[patch] = () => { throw new Error("offline"); };
    type("70");
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.getState().error).toBe("Could not reach the server.");
    expect(shown()).toBe("70");
    routes[patch] = save;
    saves.flush();
    await settle();
    expect(patches()).toHaveLength(2);
    expect(saves.drafts.get()).toEqual({});
  });
});

describe("a group that is not open", () => {
  it("does not change the chat that is", async () => {
    const { live, store } = await openRoom();
    const other: Conversation = { id: "room-bbbb-0002", title: "Other", updatedAt: 1, type: "group", messages: [] };
    store.upsertConversation(other, true);
    socket().receive({ type: "message.created", roomId: other.id, message: cloud("x", "9") });
    live.add(other.id, { ...cloud("y", "9") });
    expect(store.getState().conversations.find((item) => item.id === other.id)?.messages.map((message) => message.id)).toEqual(["y"]);
    expect(activeMessages(store.getState()).map((message) => message.id)).toEqual(["a"]);
  });
});
