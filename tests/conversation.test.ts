import { describe, expect, it } from "vitest";
import { conversationTurns } from "@api/server/conversation";

describe("bounded planner and answer context", () => {
  it("retains safe book context without forwarding assistant web answers or unbounded turns", () => {
    const turns = conversationTurns({ question: "Explain the second point", includeWeb: false, history: [
      { role: "user", content: "Old turn outside the window", includeWeb: false },
      { role: "user", content: "Headache in a 5-year-old", includeWeb: false },
      { role: "assistant", content: "Earlier generated book explanation", includeWeb: false },
      { role: "user", content: "Why?", includeWeb: false },
      { role: "assistant", content: "Private web answer", includeWeb: true },
      { role: "user", content: "x".repeat(8000), includeWeb: false },
      { role: "assistant", content: "y".repeat(8000), includeWeb: false }
    ] });
    expect(turns[0].content).toBe("Headache in a 5-year-old");
    expect(JSON.stringify(turns)).not.toContain("Private web answer");
    expect(turns.some((turn) => turn.content === "Earlier generated book explanation")).toBe(true);
    expect(turns.at(-2)?.content).toHaveLength(2000);
    expect(turns.at(-1)?.content).toHaveLength(4000);
  });
});
