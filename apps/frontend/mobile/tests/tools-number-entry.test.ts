import { describe, expect, it } from "vitest";
import { findTool } from "@pluto/shared/calculators/registry";
import { calculate, cleanNumber, numberText, usesDecimalComma } from "../src/tools/calculation";

// What a number box holds after typing or pasting.

// Every key is added to what the box shows, as on the phone.
function typed(keys: string, decimalComma = false): string {
  let [shown, value] = ["", ""];
  for (const key of keys) {
    value = cleanNumber(shown + key, decimalComma);
    shown = numberText(shown + key, value);
  }
  return value;
}

describe("typing one key at a time", () => {
  it.each([["70", "70"], ["7.35", "7.35"], ["7,35", "7.35"], ["0.125", "0.125"], ["0,125", "0.125"], [".5", ".5"], ["-2.5", "-2.5"], ["1200", "1200"], ["150000", "150000"]])("reads %j as %j", (keys, expected) => {
    expect(typed(keys)).toBe(expected);
  });

  it("keeps a number unchanged when it is cleaned again", () => {
    for (const value of ["7.35", "-2.5", "150000", "0.", "-", ""]) expect(cleanNumber(value)).toBe(value);
  });

  it.each([["1,200", 1200], ["1,50,000", 150000], ["1,234.5", 1234.5], ["1,2345", 1.2345]])("reads %j like the same text pasted", (keys, expected) => {
    expect(Number(typed(keys))).toBe(expected);
  });

  it("has no value while a grouped number is unfinished", () => {
    expect(typed("1,50,0")).toBe("");
    expect(typed("1,50,00")).toBe("");
  });

  it("follows a phone that writes decimals with a comma", () => {
    expect(["de-DE", "en-IN", "en-US", "not a locale"].map(usesDecimalComma)).toEqual([true, false, false, false]);
    expect(typed("1,200", true)).toBe("1.200");
    expect(Number(typed("1.234,5", true))).toBe(1234.5);
  });

  it("shows commas as typed and leaves out letters", () => {
    expect(numberText("1,2", "1.2")).toBe("1,2");
    expect(numberText("70 kg", "70")).toBe("70");
    expect(numberText("3,4 or 5", "")).toBe("");
  });
});

describe("pasting", () => {
  it.each([["1,200", 1200], ["150,000", 150000], ["1,234,567.8", 1234567.8], ["1.234,5", 1234.5], ["7,4", 7.4], ["70 kg", 70]])("reads %j as %d", (text, expected) => {
    expect(Number(cleanNumber(text))).toBe(expected);
  });

  // Two commas can only be thousands. This is how platelet and cell counts are written in India.
  it.each([["1,50,000", 150000], ["2,40,000", 240000], ["12,34,567", 1234567]])("reads the Indian grouping %j as %d", (text, expected) => {
    expect(Number(cleanNumber(text))).toBe(expected);
  });

  // No thousands group starts with 0, so this comma is a decimal point.
  it.each([["0,125", 0.125], ["0,250", 0.25]])("reads %j as %d", (text, expected) => {
    expect(Number(cleanNumber(text))).toBe(expected);
  });

  it.each(["3-4", "3–4", "120/80", "1e3", "150 x 10^9", "70 kg/m2", "0,125,000", "abc"])("leaves %j out, because it is not one number", (text) => {
    expect(cleanNumber(text)).toBe("");
  });

  it.each([["BE -3.5", -3.5], ["−3,5", -3.5], ["1 200", 1200], ["1.234.567", 1234567], ["1,50,000.5", 150000.5], ["-1,200", -1200], ["Hb: 7.4 g/dL", 7.4]])("reads %j as %d", (text, expected) => {
    expect(Number(cleanNumber(text))).toBe(expected);
  });
});

describe("the effect on a result", () => {
  const bmi = findTool("bmi-bsa")!;
  const bmiWith = (weight: string) => calculate(bmi, { w: cleanNumber(weight), h: "175" })?.value;

  it("is none for a decimal comma", () => expect(bmiWith("70,5")).toBe(bmiWith("70.5")));
});
