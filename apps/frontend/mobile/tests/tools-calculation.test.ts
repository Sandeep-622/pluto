import { describe, expect, it } from "vitest";
import { TOOLS, findTool } from "@pluto/shared/calculators/registry";
import type { Field, Tool } from "@pluto/shared/calculators/types";
import { shortDetail, type ToolState } from "@pluto/shared/calculators/values";
import { calculate, canBeNegative, cleanNumber, fieldsOf, insertTextOf, resultLineOf } from "../src/tools/calculation";

function filled(tool: Tool, valueOf: (field: Field) => string): ToolState {
  return Object.fromEntries(fieldsOf(tool).map((field) => [field.key, valueOf(field)]));
}

const samples: Record<string, (field: Field) => string> = {
  lowest: (field) => (field.type === "number" ? "1" : field.type === "date" ? "2026-06-01" : field.type === "select" ? "0" : ""),
  highest: (field) => (field.type === "number" ? "50" : field.type === "date" ? "2026-06-01" : field.type === "select" ? String(field.options.length - 1) : "1"),
  unfinished: (field) => (field.type === "number" ? "-" : field.type === "date" ? "" : field.type === "select" ? "99" : "")
};

describe("every calculator", () => {
  it("covers the whole registry", () => expect(TOOLS).toHaveLength(3612));

  it.each(["empty", ...Object.keys(samples)])("gives a readable result or none with %s inputs", (name) => {
    const broken = TOOLS.filter((tool) => {
      const state = name === "empty" ? {} : filled(tool, samples[name]);
      const result = calculate(tool, state);
      if (!result) return resultLineOf(tool, state) !== null;
      return typeof result.value !== "string" || !result.value || typeof shortDetail(result.detail) !== "string" || !resultLineOf(tool, state)?.startsWith(`${tool.name}: `);
    });
    expect(broken.map((tool) => tool.id)).toEqual([]);
  });

  it("has unique field keys and option labels, which the card uses as keys", () => {
    const repeated = (values: string[]) => new Set(values).size !== values.length;
    const broken = TOOLS.filter((tool) => {
      const fields = fieldsOf(tool);
      return repeated(fields.map((field) => field.key)) || fields.some((field) => field.type === "select" && repeated(field.options.map((option) => option.label)));
    });
    expect(broken.map((tool) => tool.id)).toEqual([]);
  });
});

describe("calculate", () => {
  const bmi = findTool("bmi-bsa")!;

  it("turns an exception into no result", () => {
    const failing: Tool = { ...bmi, compute: () => { throw new Error("boom"); } };
    expect(calculate(failing, {})).toBeNull();
    expect(resultLineOf(failing, {})).toBeNull();
  });

  it("writes the text for the question box", () => {
    expect(insertTextOf(bmi, { w: "70", h: "175" })).toContain(`${bmi.name}: BMI 22.9 kg/m²`);
    expect(insertTextOf(bmi, {})).toBe(`Explain ${bmi.name}`);
  });
});

describe("number typing", () => {
  it.each([
    ["12.5", "12.5"], ["1,2", "1.2"], ["1,200", "1200"], ["1,234,567.8", "1234567.8"], ["1.234,5", "1234.5"],
    [" 70 kg", "70"], ["−2.5", "-2.5"], ["1.2.3", "1.23"], ["1.", "1."], ["-", "-"], ["abc", ""]
  ])("reads %j as %j", (typed, expected) => expect(cleanNumber(typed)).toBe(expected));

  it("offers a minus key only where a value can be negative", () => {
    expect(canBeNegative("Femoral neck T-score")).toBe(true);
    expect(canBeNegative("Right eye (OD): letters extra (+) / missed (−) on that line, optional")).toBe(true);
    expect(canBeNegative("Weight")).toBe(false);
  });
});
