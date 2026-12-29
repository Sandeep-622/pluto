import { describe, expect, it } from "vitest";
import { citationIdFromHref, markCitations, unmarkCitations } from "../src/chat/citations";

describe("markCitations", () => {
  it("turns book and web markers into link tokens", () => {
    expect(markCitations("Use heparin [B1] and cite [W12].")).toBe(
      "Use heparin [B1](cite:B1) and cite [W12](cite:W12)."
    );
  });

  it("keeps adjacent markers separate", () => {
    expect(markCitations("Both [B1][B2]")).toBe("Both [B1](cite:B1)[B2](cite:B2)");
  });

  it("leaves other bracketed text and existing links alone", () => {
    const text = "[B0] [X1] [b1] \\[B2\\] [B3](https://example.com/guide)";
    expect(markCitations(text)).toBe(text);
  });

  it("is idempotent", () => {
    const once = markCitations("See [W2].");
    expect(markCitations(once)).toBe(once);
  });
});

describe("unmarkCitations", () => {
  it("restores markers inside code so they show as written", () => {
    expect(unmarkCitations("[B1](cite:B1) and [W2](cite:W2)")).toBe("[B1] and [W2]");
  });

  it("does not touch ordinary links", () => {
    expect(unmarkCitations("[B1](https://example.com)")).toBe("[B1](https://example.com)");
  });
});

describe("citationIdFromHref", () => {
  it("reads IDs from citation tokens only", () => {
    expect(citationIdFromHref("cite:B1")).toBe("B1");
    expect(citationIdFromHref("cite:W15")).toBe("W15");
    expect(citationIdFromHref("cite:X1")).toBeUndefined();
    expect(citationIdFromHref("https://example.com")).toBeUndefined();
    expect(citationIdFromHref("cite:B1/extra")).toBeUndefined();
  });
});
