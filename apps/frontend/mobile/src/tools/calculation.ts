import type { Field, Tool, ToolResult } from "@pluto/shared/calculators/types";
import { makeValues, resultText, type ToolState } from "@pluto/shared/calculators/values";

const noFields: Field[] = [];

export function fieldsOf(tool: Tool): Field[] {
  return tool.fields ?? noFields;
}

export function calculate(tool: Tool, state: ToolState): ToolResult | null {
  if (!tool.compute) return null;
  try {
    return tool.compute(makeValues(fieldsOf(tool), state));
  } catch {
    return null;
  }
}

// The line kept in the chat's history, or null while the tool has no result.
export function resultLineOf(tool: Tool, state: ToolState): string | null {
  const result = calculate(tool, state);
  return result ? resultText(tool, result) : null;
}

export function insertTextOf(tool: Tool, state: ToolState): string {
  return resultLineOf(tool, state) ?? `Explain ${tool.name}`;
}

// The phone's number pad has no minus key, so fields that can be negative ask for a fuller keyboard.
export function canBeNegative(label: string): boolean {
  return /[tz]-score|\(−\)/i.test(label);
}

// Leaves only what a web number input would accept. Pasted "1,200" is a thousand, while a typed "1,2" is a decimal.
export function cleanNumber(text: string): string {
  let value = text.trim().replace(/−/g, "-");
  if (/^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(value)) value = value.replace(/,/g, "");
  else if (/\.\d*,/.test(value)) value = value.replace(/\./g, "").replace(",", ".");
  else value = value.replace(/,/g, ".");
  const negative = value.startsWith("-");
  const [whole, ...decimals] = value.replace(/[^\d.]/g, "").split(".");
  return `${negative ? "-" : ""}${whole}${decimals.length ? `.${decimals.join("")}` : ""}`;
}
