import { describe, expect, it } from "vitest";
import { groupByRecency, restoreItem, retitleItem, withoutItem } from "../src/history/conversation-list";

// Local-time dates keep the calendar boundaries identical on every machine.
const now = new Date(2026, 11, 27, 15, 30).getTime();
const at = (day: number, hour = 12, month = 11, year = 2026) => new Date(year, month, day, hour).getTime();

type Item = { id: string; updatedAt: number; title: string };
const item = (id: string, updatedAt: number, title = id): Item => ({ id, updatedAt, title });

const outline = (sections: { title: string; data: Item[] }[]) =>
  sections.map((section) => [section.title, section.data.map((entry) => entry.id)]);

describe("groupByRecency", () => {
  it("places each chat by local calendar day", () => {
    const sections = groupByRecency(
      [
        item("today-start", at(27, 0)),
        item("yesterday-late", at(26, 23)),
        item("yesterday-start", at(26, 0)),
        item("previous-start", at(20, 0)),
        item("older-late", at(19, 23))
      ],
      now
    );
    expect(outline(sections)).toEqual([
      ["Today", ["today-start"]],
      ["Yesterday", ["yesterday-late", "yesterday-start"]],
      ["Previous 7 days", ["previous-start"]],
      ["Older", ["older-late"]]
    ]);
  });

  it("counts the whole of each day, including its first and last millisecond", () => {
    const lastOfYesterday = new Date(2026, 11, 26, 23, 59, 59, 999).getTime();
    const firstOfToday = new Date(2026, 11, 27, 0, 0, 0, 0).getTime();
    expect(outline(groupByRecency([item("a", lastOfYesterday), item("b", firstOfToday)], now))).toEqual([
      ["Today", ["b"]],
      ["Yesterday", ["a"]]
    ]);
  });

  it("sorts each section newest first and leaves out empty sections", () => {
    const sections = groupByRecency(
      [item("early", at(27, 8)), item("january", at(1, 9, 0)), item("late", at(27, 14))],
      now
    );
    expect(outline(sections)).toEqual([
      ["Today", ["late", "early"]],
      ["Older", ["january"]]
    ]);
  });

  it("files a timestamp from the future under Today and a missing timestamp under Older", () => {
    const sections = groupByRecency([item("skewed", now + 60_000), item("unknown", 0)], now);
    expect(outline(sections)).toEqual([
      ["Today", ["skewed"]],
      ["Older", ["unknown"]]
    ]);
  });

  it("returns no sections for an empty list", () => {
    expect(groupByRecency([], now)).toEqual([]);
  });
});

describe("optimistic list updates", () => {
  const list = [item("a", 3), item("b", 2), item("c", 1)];

  it("removes one item by id and leaves the original array alone", () => {
    expect(withoutItem(list, "b").map((entry) => entry.id)).toEqual(["a", "c"]);
    expect(list).toHaveLength(3);
  });

  it("puts a failed delete back exactly once", () => {
    const restored = restoreItem(withoutItem(list, "b"), list[1]);
    expect(restored.map((entry) => entry.id).sort()).toEqual(["a", "b", "c"]);
    expect(restoreItem(list, list[1])).toHaveLength(3);
  });

  it("renames one item without changing its recency", () => {
    const renamed = retitleItem(list, "b", "Dosing review");
    expect(renamed.find((entry) => entry.id === "b")).toEqual({ id: "b", updatedAt: 2, title: "Dosing review" });
    expect(renamed.find((entry) => entry.id === "a")?.title).toBe("a");
  });
});
