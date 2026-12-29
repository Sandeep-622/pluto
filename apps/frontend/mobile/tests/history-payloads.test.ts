import { describe, expect, it } from "vitest";
import { parseConversation, parseConversationList, parseDeleteResult } from "../src/history/conversation-payloads";

const summary = {
  id: "conv-today-0001",
  type: "direct",
  title: "Dosing review",
  role: "owner",
  createdAt: 1_800_000_000_000,
  updatedAt: 1_800_000_500_000
};

describe("parseConversationList", () => {
  it("returns the rows and the availability flag", () => {
    const result = parseConversationList({ conversations: [summary], available: true, viewerId: "user-1" });
    expect(result.available).toBe(true);
    expect(result.conversations).toEqual([{ ...summary, memberCount: 1 }]);
  });

  it("drops malformed rows and keeps the rest", () => {
    const result = parseConversationList({
      available: true,
      conversations: [summary, { id: "x" }, { ...summary, id: "conv-blank-0002", title: "   " }]
    });
    expect(result.conversations.map((entry) => entry.id)).toEqual(["conv-today-0001"]);
  });

  it("reports unavailable history with no rows", () => {
    expect(parseConversationList({ available: false, conversations: [] })).toEqual({ available: false, conversations: [] });
  });

  it("rejects payloads that are not the list shape", () => {
    expect(() => parseConversationList({ conversations: [] })).toThrow();
    expect(() => parseConversationList(null)).toThrow();
  });
});

describe("parseConversation", () => {
  it("unwraps the conversation from a rename response", () => {
    expect(parseConversation({ conversation: summary }).title).toBe("Dosing review");
  });

  it("rejects a response without a conversation", () => {
    expect(() => parseConversation({ ok: true })).toThrow();
  });
});

describe("parseDeleteResult", () => {
  it("accepts the delete acknowledgement", () => {
    expect(() => parseDeleteResult({ ok: true })).not.toThrow();
  });

  it("rejects any other response", () => {
    expect(() => parseDeleteResult({ ok: false })).toThrow();
    expect(() => parseDeleteResult(null)).toThrow();
  });
});
