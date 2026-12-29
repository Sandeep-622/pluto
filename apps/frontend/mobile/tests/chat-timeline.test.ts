import type { CalcItem } from "@pluto/shared/calculators/history";
import type { Message } from "@pluto/shared/history";
import { describe, expect, it } from "vitest";
import { distanceToEnd, nextFollowing } from "../src/chat/scroll";
import { buildTimeline } from "../src/chat/timeline";

const message = (id: string): Message => ({ id, role: "user", text: id, includeWeb: true, sections: [], status: "complete" });
const calculator = (id: string, afterId: string | null): CalcItem => ({ id, toolId: "bmi", state: {}, afterId, at: 0, result: null });
const ids = (messages: Message[], calculators: CalcItem[]) => buildTimeline(messages, calculators).map((item) => item.id);

describe("buildTimeline", () => {
  it("places each calculator after the message it was opened under", () => {
    expect(ids([message("m1"), message("m2")], [calculator("c2", "m1"), calculator("c1", null), calculator("c3", "m1")])).toEqual(["c1", "m1", "c2", "c3", "m2"]);
  });

  it("puts a calculator at the end when its message is gone", () => {
    expect(ids([message("m1")], [calculator("c1", "deleted")])).toEqual(["m1", "c1"]);
  });

  it("leaves out calculators that were saved in a broken form", () => {
    const good = calculator("c1", "m1");
    const broken: unknown[] = [null, "text", 7, [], {}, { ...good, id: 5 }, { ...good, toolId: undefined }, { ...good, state: null }, { ...good, state: { weight: 70 } }, { ...good, afterId: undefined }, { ...good, result: {} }];
    expect(ids([message("m1")], [...broken, good] as CalcItem[])).toEqual(["m1", "c1"]);
  });
});

describe("nextFollowing", () => {
  const at = (offset: number, content = 2000) => ({ offset, viewport: 600, content });

  it("measures the distance to the end, never below zero", () => {
    expect(distanceToEnd(at(1000))).toBe(400);
    expect(distanceToEnd(at(50, 500))).toBe(0);
  });

  it("stops when the reader moves up, and starts again near the end", () => {
    expect(nextFollowing(true, at(1200), 1400)).toBe(false);
    expect(nextFollowing(false, at(1330), 1200)).toBe(true);
    expect(nextFollowing(false, at(1250), 1200)).toBe(false);
  });

  it("keeps following when new content moves the end away", () => {
    expect(nextFollowing(true, at(1400, 2600), 1400)).toBe(true);
  });
});
