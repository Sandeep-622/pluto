import { describe, expect, it } from "vitest";
import type { Conversation } from "@pluto/shared/history";
import { chatLists } from "../src/drawer/chat-lists";
import { createPins, pinnedKey } from "../src/drawer/pins";

const chat = (id: string, type?: "direct" | "group"): Conversation => ({ id, type, title: id, updatedAt: 1, messages: [] });
const ids = (chats: Conversation[]) => chats.map((item) => item.id);

function memoryStorage(saved?: string) {
  const entries = new Map(saved === undefined ? [] : [[pinnedKey, saved]]);
  return { entries, get: (key: string) => entries.get(key) ?? null, set: (key: string, value: string) => Boolean(entries.set(key, value)) };
}

describe("drawer lists", () => {
  const chats = [chat("a"), chat("g1", "group"), chat("b", "direct"), chat("g2", "group"), chat("c")];

  it("separates groups from cases and keeps the newest first", () => {
    const { groups, cases } = chatLists(chats, []);
    expect(ids(groups)).toEqual(["g1", "g2"]);
    expect(ids(cases)).toEqual(["a", "b", "c"]);
  });

  it("moves pinned chats to the top of their own list, newest first whatever the pin order", () => {
    const { groups, cases } = chatLists(chats, ["c", "g2", "b", "gone"]);
    expect(ids(groups)).toEqual(["g2", "g1"]);
    expect(ids(cases)).toEqual(["b", "c", "a"]);
  });
});

describe("pins", () => {
  it("saves pins in the web's format, newest pin first", () => {
    const storage = memoryStorage();
    const pins = createPins(storage);
    pins.toggle(["a"]);
    pins.toggle(["b"]);
    expect(storage.entries.get(pinnedKey)).toBe('["b","a"]');
    pins.toggle(["a"]);
    expect(createPins(storage).read()).toEqual(["b"]);
  });

  it("pins a mixed choice and unpins only when all are pinned", () => {
    const pins = createPins(memoryStorage('["a"]'));
    pins.toggle(["a", "b"]);
    expect(pins.read()).toEqual(["b", "a"]);
    pins.toggle(["a", "b"]);
    expect(pins.read()).toEqual([]);
  });

  it("ignores saved data it cannot read", () => {
    expect(createPins(memoryStorage("{broken")).read()).toEqual([]);
    expect(createPins(memoryStorage('["a",3,null]')).read()).toEqual(["a"]);
  });

  it("returns the same list until it changes, and forgets it after sign-out", () => {
    const storage = memoryStorage('["a"]');
    const pins = createPins(storage);
    let calls = 0;
    const stop = pins.subscribe(() => { calls += 1; });
    expect(pins.read()).toBe(pins.read());
    storage.entries.clear();
    pins.reset();
    expect(pins.read()).toEqual([]);
    stop();
    pins.toggle(["b"]);
    expect(calls).toBe(1);
  });
});
