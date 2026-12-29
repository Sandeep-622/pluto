import { describe, expect, it } from "vitest";
import { failureMessage, removeCopy, titleRule, unavailableTitle } from "../src/history/history-messages";

describe("failureMessage", () => {
  it("asks the user to check the connection when no response arrived", () => {
    expect(failureMessage("load", undefined)).toBe("Could not load your history. Check your connection and try again.");
  });

  it("reports unavailable history when storage is not configured (503)", () => {
    expect(failureMessage("delete", 503)).toBe(`${unavailableTitle}. Try again later.`);
  });

  it("explains the title rule when a rename is rejected (400)", () => {
    expect(failureMessage("rename", 400)).toBe(titleRule);
  });

  it("names leaving a group when leaving is what failed", () => {
    expect(failureMessage("leave", 500)).toBe("Could not leave this study group. Please try again.");
  });
});

describe("removeCopy", () => {
  it("uses delete wording for a direct chat", () => {
    expect(removeCopy(false)).toEqual({
      action: "Delete",
      title: "Delete this chat?",
      message: "It will be removed from your history. This cannot be undone."
    });
  });

  it("uses leave wording for a study group and says the others are unaffected", () => {
    const copy = removeCopy(true);
    expect(copy.action).toBe("Leave group");
    expect(copy.title).toBe("Leave this study group?");
    expect(copy.message).toContain("other members are not affected");
  });
});
