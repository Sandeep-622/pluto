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

// Whether this phone writes 1.5 as "1,5". It decides what "1,200" means.
export function usesDecimalComma(locale?: string): boolean {
  try {
    return new Intl.NumberFormat(locale).format(1.5).includes(",");
  } catch {
    return false;
  }
}

// 1,200 and 1,234,567.8, and the Indian 1,50,000. A number that starts with 0 has no thousands.
const commaGroups = /^[1-9](\d{0,2}(,\d{3})+|\d?(,\d{2})+,\d{3})(\.\d*)?$/;
// 1.234,5 and 1.234.567
const dotGroups = /^[1-9]\d{0,2}((\.\d{3})+,\d+|(\.\d{3}){2,})$/;

function readNumber(digits: string, decimalComma: boolean): string {
  if (decimalComma && /^\d*,\d*$/.test(digits)) return digits.replace(",", ".");
  if (commaGroups.test(digits)) return digits.replace(/,/g, "");
  if (dotGroups.test(digits)) return digits.replace(/\./g, "").replace(",", ".");
  const commas = digits.split(",").length - 1;
  // Not a number yet, such as "1,50,0" on the way to 1,50,000.
  if (commas > 1 || (commas === 1 && digits.includes("."))) return "";
  const [whole, ...decimals] = digits.replace(",", ".").split(".");
  return decimals.length ? `${whole}.${decimals.join("")}` : whole;
}

// The value a web number input would have, or "" when the text is not one number. A wrong number would give a wrong
// result, so ranges, fractions and anything else unclear are left out instead of being guessed.
export function cleanNumber(text: string, decimalComma = false): string {
  const value = text.trim().replace(/[−–]/g, "-").replace(/(\d)[\s'’](?=\d{3}(?!\d))/g, "$1");
  if (/^-?[.,]?$/.test(value)) return value.replace(",", ".");
  const [found, ...others] = value.matchAll(/\d[\d.,]*|[.,]\d+/g);
  if (!found || others.length) return "";
  const number = readNumber(found[0], decimalComma);
  return number && /(^|\s)-\s?$/.test(value.slice(0, found.index)) ? `-${number}` : number;
}

// What the box shows while someone types. Commas stay as typed, because "1,2" may still become "1,200".
export function numberText(text: string, value: string): string {
  return text.includes(",") && /^[-−]?[\d.,]*$/.test(text.trim()) ? text.trim() : value;
}
