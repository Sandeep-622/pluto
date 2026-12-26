import { describe, expect, it } from "vitest";
import { addCalcItem, moveCalcItems, removeCalcItem, updateCalcItem } from "../apps/frontend/web/src/lib/calculators/history";

describe("chat calculators", () => {
  it("adds several calculators in order, each anchored after a message", () => {
    let h = addCalcItem({}, "c1", { id: "x", toolId: "a", afterId: null, at: 1 });
    h = addCalcItem(h, "c1", { id: "y", toolId: "a", afterId: "m2", at: 2 });
    expect(h.c1.map((i) => [i.id, i.afterId, i.result])).toEqual([["x", null, null], ["y", "m2", null]]);
  });
  it("records inputs and the result, and removes an item", () => {
    let h = addCalcItem({}, "c1", { id: "x", toolId: "a", afterId: null, at: 1 });
    h = updateCalcItem(h, "c1", "x", { state: { w: "18" }, result: "A: 56 mL/h" });
    expect(h.c1[0]).toMatchObject({ state: { w: "18" }, result: "A: 56 mL/h" });
    expect(updateCalcItem(h, "c1", "missing", { state: {}, result: null })).toBe(h);
    expect(removeCalcItem(h, "c1", "x").c1).toEqual([]);
  });
  it("moves a new chat's calculators to its id and keeps others apart", () => {
    let h = addCalcItem({}, "new", { id: "x", toolId: "a", afterId: null, at: 1 });
    h = addCalcItem(h, "other", { id: "y", toolId: "b", afterId: null, at: 2 });
    h = moveCalcItems(h, "new", "c9");
    expect(h.new).toBeUndefined();
    expect(h.c9.map((i) => i.id)).toEqual(["x"]);
    expect(h.other).toHaveLength(1);
  });
});
