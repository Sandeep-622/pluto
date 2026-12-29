import { cleanConversationTitle, maxConversationTitleLength } from "@pluto/shared/history";
import { describe, expect, it } from "vitest";
import { actionsFor, addToSelection, keepListed, toggleInSelection } from "../src/drawer/selection";

describe("chat selection", () => {
  it("starts with one chat and adds more of the same kind", () => {
    const first = addToSelection(null, "case", "a");
    expect(first).toEqual({ kind: "case", ids: ["a"] });
    expect(addToSelection(first, "case", "a")).toBe(first);
    expect(toggleInSelection(first, "case", "b")).toEqual({ kind: "case", ids: ["a", "b"] });
  });

  it("never mixes groups and cases", () => {
    const cases = addToSelection(null, "case", "a");
    expect(addToSelection(cases, "group", "g")).toBe(cases);
    expect(toggleInSelection(cases, "group", "g")).toBe(cases);
  });

  it("ends when the last chat is taken out", () => {
    const two = { kind: "case" as const, ids: ["a", "b"] };
    expect(toggleInSelection(two, "case", "a")).toEqual({ kind: "case", ids: ["b"] });
    expect(toggleInSelection({ kind: "case", ids: ["b"] }, "case", "b")).toBeNull();
  });

  it("drops chats that are no longer listed", () => {
    const two = { kind: "group" as const, ids: ["a", "b"] };
    expect(keepListed(two, [{ id: "b" }, { id: "c" }])).toEqual({ kind: "group", ids: ["b"] });
    expect(keepListed(two, [])).toBeNull();
    expect(keepListed(null, [{ id: "a" }])).toBeNull();
  });
});

describe("chat actions", () => {
  it("offers rename for one case only", () => {
    expect(actionsFor("case", 1)).toEqual(["pin", "rename", "delete"]);
    expect(actionsFor("case", 2)).toEqual(["pin", "delete"]);
  });

  it("offers leaving only for the open group, and never deletes a group", () => {
    expect(actionsFor("group", 1)).toEqual(["invite", "pin", "unread"]);
    expect(actionsFor("group", 3)).toEqual(["pin", "unread"]);
    expect(actionsFor("group", 1, true)).toEqual(["invite", "pin", "unread", "leave"]);
  });
});

describe("chat names", () => {
  it("trims and cuts names at the shared limit", () => {
    expect(maxConversationTitleLength).toBe(100);
    expect(cleanConversationTitle("  Iron \n")).toBe("Iron");
    expect(cleanConversationTitle(`${"x".repeat(99)} tail`)).toBe("x".repeat(99));
    expect(cleanConversationTitle("   ")).toBe("");
  });
});
