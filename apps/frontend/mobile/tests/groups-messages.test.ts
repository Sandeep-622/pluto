import { describe, expect, it } from "vitest";
import type { AnswerSection, CloudMessage } from "@pluto/shared/contract";
import type { Message } from "@pluto/shared/history";
import { addMessage, applyRoomEvent, mergePage, restoreNewer } from "../src/groups/room-messages";

const roomId = "room-aaaa-0001";
const none = new Set<string>();
const section = (text: string, status: AnswerSection["status"] = "complete"): AnswerSection => ({ kind: "combined", text, sources: [], status });
const stored = (id: string, seq: string, extra: Partial<Message> = {}): Message =>
  ({ id, seq, role: "user", text: `Text ${id}`, includeWeb: true, sections: [], status: "complete", ...extra });
const unsent = (id: string): Message => ({ id, role: "user", text: `Text ${id}`, includeWeb: true, sections: [], status: "complete" });
const answer = (id: string, seq: string | undefined, status: Message["status"], text = ""): Message =>
  ({ id, seq, role: "assistant", text: "", includeWeb: true, sections: text ? [section(text, status)] : [], status });
const calc = (id: string, seq: string, weight: string, updatedAt: number) =>
  stored(id, seq, { calc: { toolId: "bmi", state: { weight }, result: null, updatedBy: "other", updatedAt } });
const cloud = (message: Message): CloudMessage =>
  ({ ...message, seq: message.seq ?? "0", senderType: message.role, senderId: "other", createdAt: 1 });
const ids = (messages: Message[]) => messages.map((message) => message.id);

describe("adding a live message", () => {
  it("adds it once, whichever of the event and the server's reply comes first", () => {
    const sent = [stored("a", "1"), unsent("b")];
    const byReply = addMessage(sent, stored("b", "2"), null);
    const byEvent = applyRoomEvent(byReply, { type: "message.created", roomId, message: cloud(stored("b", "2")) }, null);
    expect(ids(byEvent)).toEqual(["a", "b"]);
    expect(byEvent[1].seq).toBe("2");
  });

  it("sorts a late message into the server's order without moving an unsent one", () => {
    const messages = [stored("a", "1"), stored("c", "3"), unsent("mine")];
    expect(ids(addMessage(messages, stored("b", "2"), null))).toEqual(["a", "b", "c", "mine"]);
  });

  it("keeps a failed answer where it was when the chat goes on", () => {
    const messages = [stored("a", "1"), answer("failed", undefined, "error")];
    expect(ids(addMessage(messages, stored("b", "2"), null))).toEqual(["a", "failed", "b"]);
  });

  it("returns the same list when nothing changed", () => {
    const messages = [stored("a", "1")];
    expect(addMessage(messages, stored("a", "1"), null)).toBe(messages);
  });
});

describe("answers", () => {
  const delta = (text: string) => ({ type: "bot.delta" as const, roomId, messageId: "bot", sections: [section(text, "loading")] });
  const done = { type: "bot.done" as const, roomId, messageId: "bot", sections: [section("All of it")], status: "complete" as const };

  it("shows another member's answer as it grows", () => {
    const messages = applyRoomEvent([answer("bot", "1", "loading")], delta("Half"), null);
    expect(messages[0].sections[0].text).toBe("Half");
    expect(applyRoomEvent(messages, done, null)[0]).toMatchObject({ status: "complete", sections: [{ text: "All of it" }] });
  });

  it("ignores a part that arrives after the end", () => {
    const finished = [answer("bot", "1", "complete", "All of it")];
    expect(applyRoomEvent(finished, delta("Half"), null)).toBe(finished);
  });

  it("leaves the answer this phone is streaming to the stream", () => {
    const streaming = [answer("bot", undefined, "loading", "Half of i")];
    expect(applyRoomEvent(streaming, delta("Half"), "bot")).toBe(streaming);
    expect(applyRoomEvent(streaming, done, "bot")).toBe(streaming);
    const [placed] = applyRoomEvent(streaming, { type: "message.created", roomId, message: cloud(answer("bot", "2", "loading")) }, "bot");
    expect(placed).toMatchObject({ seq: "2", sections: [{ text: "Half of i" }] });
    expect(mergePage(streaming, [answer("bot", "2", "complete", "All of it")], none, "bot")[0].sections[0].text).toBe("Half of i");
  });

  it("keeps the reason when an answer stops before its first word", () => {
    const stopped = [answer("bot", "1", "stopped", "")].map((message) => ({ ...message, sections: [{ ...section("", "stopped"), notice: "Response stopped on this phone." }] }));
    const next = applyRoomEvent(stopped, { ...done, sections: [], status: "stopped" }, null);
    expect(next[0].sections[0].notice).toBe("Response stopped on this phone.");
  });
});

describe("the server's list", () => {
  it("adds what was missed, and removes what was deleted meanwhile", () => {
    const messages = [stored("a", "1"), stored("deleted", "2"), stored("c", "3")];
    expect(ids(mergePage(messages, [stored("a", "1"), stored("c", "3"), stored("d", "4")], none, null))).toEqual(["a", "c", "d"]);
  });

  it("keeps messages that came after it was requested, and unsent ones", () => {
    const messages = [stored("a", "1"), stored("live", "2"), unsent("mine")];
    expect(ids(mergePage(messages, [stored("a", "1")], new Set(["live"]), null))).toEqual(["a", "live", "mine"]);
  });

  it("does not turn back a finished answer or a newer calculator", () => {
    const messages = [answer("bot", "1", "complete", "All of it"), calc("tool", "2", "70", 200)];
    expect(mergePage(messages, [answer("bot", "1", "loading"), calc("tool", "2", "60", 100)], none, null)).toBe(messages);
  });

  it("takes a finished answer that this phone lost", () => {
    const messages = [answer("bot", "1", "error", "Half")];
    expect(mergePage(messages, [answer("bot", "1", "complete", "All of it")], none, null)[0]).toMatchObject({ status: "complete", sections: [{ text: "All of it" }] });
  });

  it("keeps unchanged messages as they are, so they are not drawn again", () => {
    const messages = [stored("a", "1"), stored("b", "2")];
    expect(mergePage(messages, [stored("a", "1"), stored("b", "2")], none, null)).toBe(messages);
  });
});

describe("a list the chat store loaded by itself", () => {
  it("does not undo live events", () => {
    const before = [stored("a", "1"), answer("bot", "2", "complete", "All of it"), stored("live", "3")];
    const after = [stored("a", "1"), answer("bot", "2", "loading")];
    const next = restoreNewer(before, after, new Set(["bot", "live"]), none);
    expect(ids(next)).toEqual(["a", "bot", "live"]);
    expect(next[1].status).toBe("complete");
  });

  it("wins for messages that only the saved copy on this phone knew", () => {
    const before = [answer("bot", "1", "stopped", "Half")];
    const after = [answer("bot", "1", "loading")];
    expect(restoreNewer(before, after, none, none)).toBe(after);
  });
});

describe("shared calculators", () => {
  const updated = (message: Message) => ({ type: "message.updated" as const, roomId, message: cloud(message) });

  it("takes a newer change and ignores an older one", () => {
    const messages = [calc("tool", "1", "70", 200)];
    expect(applyRoomEvent(messages, updated(calc("tool", "1", "80", 300)), null)[0].calc?.state).toEqual({ weight: "80" });
    expect(applyRoomEvent(messages, updated(calc("tool", "1", "60", 100)), null)).toBe(messages);
  });

  it("does not bring back a deleted one", () => {
    const messages = applyRoomEvent([calc("tool", "1", "70", 200)], { type: "message.deleted", roomId, messageId: "tool" }, null);
    expect(applyRoomEvent(messages, updated(calc("tool", "1", "80", 300)), null)).toEqual([]);
  });
});
