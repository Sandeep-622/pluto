import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { highlight, splitRange } from "../apps/frontend/web/src/components/calculators/highlight";

const html = (text: string, mode?: "text" | "caution") => renderToStaticMarkup(createElement(Fragment, null, ...highlight(text, mode)));

describe("description highlighting", () => {
  it("bolds acronyms that have a full form", () => {
    expect(html("PECARN (Pediatric Emergency Care Applied Research Network) rule")).toContain('<mark class="hl-term">PECARN</mark>');
  });
  it("flags warnings in cautions", () => {
    expect(html("Not valid < 4 h; do not use", "caution")).toContain('<mark class="hl-warn">Not valid</mark>');
  });
  it("leaves plain text unchanged", () => expect(html("Enter weight in kg.")).toBe("Enter weight in kg."));
});

describe("score range lines", () => {
  it("splits result, probable diagnosis and note", () => {
    expect(splitRange("0–1: low risk, ≈ 0%")).toEqual({ score: "0–1", dx: "low risk", note: ", ≈ 0%" });
    expect(splitRange("≤ 3: low risk — consider discharge")).toEqual({ score: "≤ 3", dx: "low risk", note: " — consider discharge" });
    expect(splitRange("13–18: unstable")).toEqual({ score: "13–18", dx: "unstable", note: "" });
    expect(splitRange("Typical BSA: newborn ≈ 0.25 m²")).toEqual({ score: "Typical BSA", dx: "newborn ≈ 0.25 m²", note: "" });
    expect(splitRange("Anti-SSA/Ro positive: 3 points")).toEqual({ score: "Anti-SSA/Ro positive", dx: "3 points", note: "" });
    expect(splitRange("Ocular Staining Score ≥ 5 (or van Bijsterveld ≥ 4): 1 point").score).toBe("Ocular Staining Score ≥ 5 (or van Bijsterveld ≥ 4)");
    expect(splitRange("Sensitivity 96%, specificity 95%")).toEqual({ dx: "", note: "Sensitivity 96%, specificity 95%" });
  });
});
