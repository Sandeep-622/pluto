import type { ConversationSummary } from "@pluto/shared/contract";
import { describe, expect, it } from "vitest";
import { buildHistorySections, toConversationRow, validateConversationTitle } from "../src/history/conversation-view";
import { titleRule } from "../src/history/history-messages";

const now = new Date(2026, 11, 27, 15, 30).getTime();

function conversation(overrides: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    id: "conv-today-0001",
    type: "direct",
    title: "Dosing review",
    role: "owner",
    createdAt: now,
    updatedAt: new Date(2026, 11, 27, 10, 42).getTime(),
    memberCount: 1,
    ...overrides
  };
}

describe("toConversationRow", () => {
  it("shows the clock time for a chat updated today", () => {
    expect(toConversationRow(conversation(), now)).toMatchObject({
      id: "conv-today-0001",
      title: "Dosing review",
      isGroup: false,
      canRename: true,
      subtitle: "10:42 AM"
    });
  });

  it("uses 12-hour clock labels around midnight and noon", () => {
    const midnight = new Date(2026, 11, 27, 0, 7).getTime();
    const noon = new Date(2026, 11, 27, 12, 0).getTime();
    expect(toConversationRow(conversation({ updatedAt: midnight }), now).subtitle).toBe("12:07 AM");
    expect(toConversationRow(conversation({ updatedAt: noon }), now).subtitle).toBe("12:00 PM");
  });

  it("shows the date for older chats and adds the year only when it differs", () => {
    const thisYear = new Date(2026, 11, 20, 9, 5).getTime();
    const lastYear = new Date(2025, 4, 3, 17, 0).getTime();
    expect(toConversationRow(conversation({ updatedAt: thisYear }), now).subtitle).toBe("Dec 20");
    expect(toConversationRow(conversation({ updatedAt: lastYear }), now).subtitle).toBe("May 3, 2025");
  });

  it("labels a missing timestamp instead of showing 1970", () => {
    expect(toConversationRow(conversation({ updatedAt: 0 }), now).subtitle).toBe("Date unknown");
  });

  it("marks a study group, counts its members, and does not offer rename", () => {
    expect(toConversationRow(conversation({ type: "group", memberCount: 4 }), now)).toMatchObject({
      isGroup: true,
      canRename: false,
      subtitle: "Study group · 4 members · 10:42 AM"
    });
  });

  it("uses the singular for a group with one member", () => {
    expect(toConversationRow(conversation({ type: "group", memberCount: 1 }), now).subtitle).toBe(
      "Study group · 1 member · 10:42 AM"
    );
  });
});

describe("buildHistorySections", () => {
  it("groups summaries into rows by recency", () => {
    const sections = buildHistorySections(
      [conversation({ id: "conv-older-0001", updatedAt: new Date(2026, 0, 2).getTime() }), conversation()],
      now
    );
    expect(sections.map((section) => [section.title, section.data.map((row) => row.id)])).toEqual([
      ["Today", ["conv-today-0001"]],
      ["Older", ["conv-older-0001"]]
    ]);
  });
});

describe("validateConversationTitle", () => {
  it("trims the title before it is saved", () => {
    expect(validateConversationTitle("  Lisinopril dosing  ")).toEqual({ ok: true, title: "Lisinopril dosing" });
  });

  it("rejects a blank title with the title rule", () => {
    expect(validateConversationTitle("   ")).toEqual({ ok: false, message: titleRule });
  });

  it("accepts exactly 100 characters and rejects 101", () => {
    expect(validateConversationTitle("a".repeat(100)).ok).toBe(true);
    expect(validateConversationTitle("a".repeat(101)).ok).toBe(false);
  });
});
