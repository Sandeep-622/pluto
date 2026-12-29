import { describe, expect, it, vi } from "vitest";
import { createCalcHistoryStore, newChatKey } from "../src/tools/calc-history-store";
import { parseRecentTools, pushRecentTool } from "../src/tools/recent-tools";

function memoryStorage() {
  const saved = new Map<string, string>();
  return {
    saved,
    get: (key: string) => saved.get(key) ?? null,
    set: (key: string, value: string) => Boolean(saved.set(key, value)),
    remove: (key: string) => void saved.delete(key)
  };
}

describe("calculator history", () => {
  it("keeps inputs and results after a restart", () => {
    const storage = memoryStorage();
    const store = createCalcHistoryStore(storage);
    const id = store.add("c1", "bmi-bsa", "m1", 1);
    store.update("c1", id, { w: "70" }, "BMI: 22");
    expect(createCalcHistoryStore(storage).read("c1")).toEqual([{ id, toolId: "bmi-bsa", afterId: "m1", at: 1, state: { w: "70" }, result: "BMI: 22" }]);
  });

  it("keeps the newest 50 per chat and leaves other chats alone", () => {
    const store = createCalcHistoryStore(memoryStorage());
    store.add("other", "bmi-bsa", null, 0);
    for (let at = 0; at < 55; at += 1) store.add("c1", `tool-${at}`, null, at);
    expect(store.read("c1")).toHaveLength(50);
    expect(store.read("c1")[0].toolId).toBe("tool-5");
    expect(store.read("other")).toHaveLength(1);
  });

  it("gives cards opened in the same instant different ids", () => {
    const store = createCalcHistoryStore(memoryStorage());
    expect(store.add("c1", "a", null, 7)).not.toBe(store.add("c1", "a", null, 7));
  });

  it("carries a new chat's calculators to its id", () => {
    const storage = memoryStorage();
    const store = createCalcHistoryStore(storage);
    store.add("c9", "first", null, 1);
    store.add(newChatKey, "second", null, 2);
    store.move(newChatKey, "c9");
    expect(store.read(newChatKey)).toEqual([]);
    expect(createCalcHistoryStore(storage).read("c9").map((item) => item.toolId)).toEqual(["first", "second"]);
  });

  it("removes a card, and the saved entry with the last one", () => {
    const storage = memoryStorage();
    const store = createCalcHistoryStore(storage);
    const id = store.add("c1", "a", null, 1);
    store.remove("c1", id);
    expect(store.read("c1")).toEqual([]);
    expect(storage.saved.size).toBe(0);
  });

  it("tells only the changed chat, and only about real changes", () => {
    const store = createCalcHistoryStore(memoryStorage());
    const [changed, other] = [vi.fn(), vi.fn()];
    store.subscribe("c1", changed);
    store.subscribe("c2", other);
    store.add("c1", "a", null, 1);
    store.update("c1", "missing", {}, null);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });

  it("forgets everything when storage is erased at sign-out", () => {
    const storage = memoryStorage();
    const store = createCalcHistoryStore(storage);
    store.add("c1", "a", null, 1);
    const changed = vi.fn();
    store.subscribe("c1", changed);
    storage.saved.clear();
    store.reset();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(store.read("c1")).toEqual([]);
  });

  it("treats damaged storage as empty", () => {
    const storage = memoryStorage();
    storage.get = () => '{"c1":"oops"}';
    expect(createCalcHistoryStore(storage).read("c1")).toEqual([]);
  });

  it("leaves out calculators that were saved in a broken form", () => {
    const good = { id: "c1", toolId: "a", state: { weight: "70" }, afterId: "m1", at: 1, result: null };
    const broken = [null, "text", 7, [], {}, { ...good, id: 5 }, { ...good, toolId: undefined }, { ...good, state: null }, { ...good, state: { weight: 70 } }, { ...good, afterId: undefined }, { ...good, result: {} }];
    const storage = memoryStorage();
    storage.get = () => JSON.stringify({ c1: [...broken, good] });
    expect(createCalcHistoryStore(storage).read("c1")).toEqual([good]);
  });
});

describe("recent tools", () => {
  it("keeps the last three, newest first, without repeats", () => {
    expect(["a", "b", "c", "a", "d"].reduce(pushRecentTool, [])).toEqual(["d", "a", "c"]);
  });

  it("ignores damaged storage", () => {
    expect(parseRecentTools(null)).toEqual([]);
    expect(parseRecentTools("{")).toEqual([]);
    expect(parseRecentTools('["a",1,"b"]')).toEqual(["a", "b"]);
  });
});
