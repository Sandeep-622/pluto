import type { Field, Tool, ToolResult, Values } from "./types";

export type ToolState = Record<string, string>;

export function makeValues(fields: Field[], state: ToolState): Values {
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const selectValue = (key: string) => {
    const field = byKey.get(key);
    const raw = state[key];
    if (!field || field.type !== "select" || raw === undefined || raw === "") return NaN;
    return field.options[Number(raw)]?.value ?? NaN;
  };
  return {
    n: (key) => (state[key] === undefined || state[key].trim() === "" ? NaN : Number(state[key])),
    s: selectValue,
    c: (key) => state[key] === "1",
    d: (key) => (state[key] ? new Date(`${state[key]}T00:00:00`).getTime() : NaN),
    raw: (key) => state[key] ?? "",
    total: () => fields.reduce((sum, field) => sum + (field.type === "select" ? (Number.isNaN(selectValue(field.key)) ? 0 : selectValue(field.key)) : field.type === "check" && state[field.key] === "1" ? field.points ?? 1 : 0), 0),
    allSelected: () => fields.every((field) => field.type !== "select" || !Number.isNaN(selectValue(field.key)))
  };
}

/** First sentence of the detail: the interpretation / probable diagnosis. */
export function shortDetail(detail?: string) {
  if (!detail) return "";
  return detail.match(/^[\s\S]*?[.!?](?=\s+[A-Z(<>≥≤≈])/)?.[0] ?? detail;
}

export function resultText(tool: Tool, result: ToolResult) {
  return `${tool.name}: ${result.value}${result.detail ? ` — ${shortDetail(result.detail)}` : ""}`;
}

/** Splits a score-range line into result (score/range), probable diagnosis and the remaining note. */
export function splitRange(line: string): { score?: string; dx: string; note: string } {
  // Any short "label: output" line splits, so every row of the box lines up in two columns.
  const m = line.match(/^([^:]{1,80}):\s+(.+)$/);
  if (!m || /\.\s/.test(m[1])) return { dx: "", note: line };
  const rest = m[2];
  const d = rest.match(/^(.+?)(\s*(?:—|;|,(?=\s)|\(|$)[\s\S]*)$/);
  if (!d || !/[a-z]/i.test(d[1])) return { score: m[1], dx: "", note: rest };
  return { score: m[1], dx: d[1].replace(/^≈\s*/, (x) => x), note: d[2] };
}
