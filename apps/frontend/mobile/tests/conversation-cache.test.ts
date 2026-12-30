import { beforeEach, describe, expect, it } from "vitest";
import { CHAT_TTL_MS, historyKey, type Conversation, type Message } from "@pluto/shared/history";
import { createConversationCache } from "../src/conversations/cache";
import { maxConversations, notLoaded } from "../src/conversations/state";

const now = 1_800_000_000_000;
let entries: Map<string, string>;
let written: string[];
let full: boolean;

const storage = {
  get: (key: string) => entries.get(key) ?? null,
  set: (key: string, value: string) => {
    if (full) return false;
    written.push(key);
    entries.set(key, value);
    return true;
  },
  remove: (key: string) => void entries.delete(key)
};
const message = (id: string, extra: Partial<Message> = {}): Message => ({ id, role: "user", text: id, includeWeb: true, sections: [], status: "complete", ...extra });
const chat = (id: string, messages: Message[] = [message(`${id}-1`)], updatedAt = now): Conversation => ({ id, title: id, updatedAt, messages });
const keyOf = (id: string) => `${historyKey}:${id}`;

beforeEach(() => {
  entries = new Map();
  written = [];
  full = false;
});

describe("the saved chats", () => {
  it("come back after a restart, with messages read one chat at a time", () => {
    createConversationCache(storage).save([chat("a"), chat("b")]);
    const cache = createConversationCache(storage);
    expect(cache.list(now).map((item) => [item.id, item.messages === notLoaded])).toEqual([["a", true], ["b", true]]);
    expect(cache.messages("a")).toEqual([message("a-1")]);
    expect(cache.messages("unknown")).toBeNull();
  });

  it("are written again only where something changed", () => {
    const cache = createConversationCache(storage);
    const [a, b] = [chat("a"), chat("b")];
    cache.save([a, b]);
    written = [];
    cache.save([a, b]);
    expect(written).toEqual([]);
    cache.save([a, { ...b, messages: [...b.messages, message("b-2")] }]);
    expect(written).toEqual([keyOf("b")]);
  });

  it("keep a chat whose messages were never read", () => {
    createConversationCache(storage).save([chat("a"), chat("b")]);
    const cache = createConversationCache(storage);
    cache.save(cache.list(now));
    expect(cache.messages("b")).toEqual([message("b-1")]);
  });

  it("leave nothing of a deleted chat on the phone", () => {
    createConversationCache(storage).save([chat("a"), chat("b")]);
    const cache = createConversationCache(storage);
    cache.save(cache.list(now).filter((item) => item.id !== "a"));
    expect([...entries.values()].join()).not.toContain("a-1");
    expect(entries.has(keyOf("a"))).toBe(false);
  });

  it("leave nothing of an expired chat after the next save", () => {
    createConversationCache(storage).save([chat("new"), chat("old", undefined, now - CHAT_TTL_MS - 1)]);
    const cache = createConversationCache(storage);
    const list = cache.list(now);
    expect(list.map((item) => item.id)).toEqual(["new"]);
    cache.save(list);
    expect(entries.has(keyOf("old"))).toBe(false);
  });

  it("are limited in number and in length", () => {
    const messages = Array.from({ length: 130 }, (_, index) => message(`m${index}`));
    createConversationCache(storage).save([chat("long", messages), ...Array.from({ length: maxConversations + 5 }, (_, index) => chat(`c${index}`))]);
    const cache = createConversationCache(storage);
    expect(cache.list(now)).toHaveLength(maxConversations);
    const saved = cache.messages("long")!;
    expect([saved.length, saved[0].id, saved.at(-1)?.id]).toEqual([100, "m30", "m129"]);
  });

  it("show an answer that was cut off by a restart as stopped", () => {
    createConversationCache(storage).save([chat("a", [message("a-1", { role: "assistant", status: "loading" })])]);
    expect(createConversationCache(storage).messages("a")?.[0].status).toBe("stopped");
  });
});

describe("when something goes wrong", () => {
  it("reports a full phone and writes everything once there is room", () => {
    const cache = createConversationCache(storage);
    full = true;
    expect(cache.save([chat("a")])).toBe(false);
    full = false;
    expect(cache.save([chat("a")])).toBe(true);
    expect(createConversationCache(storage).messages("a")).toHaveLength(1);
  });

  it("loses only the chat whose messages are damaged", () => {
    createConversationCache(storage).save([chat("a"), chat("b")]);
    entries.set(keyOf("a"), "{ broken");
    const cache = createConversationCache(storage);
    expect(cache.list(now)).toHaveLength(2);
    expect(cache.messages("a")).toBeNull();
    expect(cache.messages("b")).toHaveLength(1);
  });

  it("reads a list in which an earlier version saved a group without members", () => {
    createConversationCache(storage).save([{ ...chat("group"), type: "group", memberCount: 0 }, chat("a")]);
    const cache = createConversationCache(storage);
    expect(cache.list(now).map((item) => [item.id, item.type, item.memberCount])).toEqual([["group", "group", undefined], ["a", undefined, undefined]]);
    expect(cache.messages("group")).toHaveLength(1);
  });

  it("throws for a damaged list, so that the store can warn before it overwrites anything", () => {
    entries.set(historyKey, "{ broken");
    expect(() => createConversationCache(storage).list(now)).toThrow();
  });

  it("forgets what it wrote after the storage was erased", () => {
    const cache = createConversationCache(storage);
    const a = chat("a");
    cache.save([a]);
    entries.clear();
    cache.reset();
    cache.save([a]);
    expect(createConversationCache(storage).messages("a")).toHaveLength(1);
  });
});
