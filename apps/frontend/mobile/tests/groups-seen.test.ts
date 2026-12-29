import { describe, expect, it, vi } from "vitest";
import type { Conversation } from "@pluto/shared/history";
import { createSeenGroups, findUnreadGroups, sameGroups } from "../src/groups/seen-groups";

function memoryStorage(entries: Record<string, string> = {}) {
  return { entries, get: (key: string) => entries[key] ?? null, set: (key: string, value: string) => { entries[key] = value; return true; } };
}
const chat = (id: string, updatedAt: number, type: "group" | "direct" = "group"): Conversation => ({ id, title: id, updatedAt, type, messages: [] });

describe("unread groups", () => {
  it("are groups with news since they were last seen, except the open one", () => {
    const chats = [chat("new", 20), chat("seen", 20), chat("never", 20), chat("open", 20), chat("direct", 20, "direct")];
    expect([...findUnreadGroups(chats, "open", { new: 10, seen: 20, open: 0 })]).toEqual(["new", "never"]);
  });

  it("remembers times on the phone and never moves one back", () => {
    const storage = memoryStorage();
    const seen = createSeenGroups(storage);
    seen.markSeen("a", 20);
    seen.markSeen("a", 10);
    expect(createSeenGroups(storage).read()).toEqual({ a: 20 });
  });

  it("can be marked as unread, and forgotten on sign-out", () => {
    const storage = memoryStorage();
    const seen = createSeenGroups(storage);
    const listener = vi.fn();
    seen.subscribe(listener);
    seen.markSeen("a", 20);
    seen.markUnread("a");
    expect(findUnreadGroups([chat("a", 5)], null, seen.read()).has("a")).toBe(true);
    seen.markSeen("b", 20);
    for (const key of Object.keys(storage.entries)) delete storage.entries[key];
    seen.reset();
    expect(seen.read()).toEqual({});
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it("ignores saved data it cannot read", () => {
    expect(createSeenGroups(memoryStorage({ "group-seen-v1": "{" })).read()).toEqual({});
    expect(createSeenGroups(memoryStorage({ "group-seen-v1": '{"a":"x","b":3}' })).read()).toEqual({ b: 3 });
  });

  it("compares sets by content", () => {
    expect(sameGroups(new Set(["a", "b"]), new Set(["b", "a"]))).toBe(true);
    expect(sameGroups(new Set(["a"]), new Set(["b"]))).toBe(false);
  });
});
