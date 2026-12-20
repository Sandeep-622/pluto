import type { ReactNode } from "react";

const WARN = "do not|not valid|not validated|not for|not recommended|unreliable|never|avoid|overestimates?|underestimates?|not a diagnosis|misleading";
const NUM = String.raw`[<>≥≤≈~]?\s?−?\d[\d.,]*(?:\s?[–-]\s?−?\d[\d.,]*)?\s?(?:%|mL\/kg\/h|mL\/kg|mL\/min(?:\/1\.73\s?m²)?|mL|mg\/dL|mmol\/L|mEq\/L|g\/dL|kg\/m²|kg|cm|m²|kcal\/day|mmHg|points?|hours?|h\b|days?|weeks?|w\b|years?|y\b|months?|min)?`;
const ACRONYM = String.raw`\b[A-Z][A-Za-z0-9-]*[A-Z0-9][A-Za-z0-9-]*\b(?=\s\()`;

type Mode = "text" | "caution";

/** Wraps key terms: acronyms with full forms, numbers/thresholds, and outcome words coloured by severity. */
export function highlight(text: string, mode: Mode = "text"): ReactNode[] {
  const out: ReactNode[] = [];
  const rest = text;
  let k = 0;
  const parts = [`(${ACRONYM})`];
  if (mode !== "text") parts.push(`(${NUM})`);
  if (mode === "caution") parts.push(`\\b(${WARN})\\b`);
  const re = new RegExp(parts.join("|"), "gi");
  let last = 0;
  for (const m of rest.matchAll(re)) {
    const [whole] = m;
    if (!whole.trim() || (mode !== "text" && m[2] && !/\d/.test(whole))) continue;
    const i = m.index ?? 0;
    if (i > last) out.push(rest.slice(last, i));
    const g = m.slice(1).findIndex((x) => x !== undefined);
    const cls = g === 0 ? "hl-term" : g === 1 ? "hl-num" : "hl-warn";
    if (g === 0 && !/[A-Z].*[A-Z0-9]/.test(whole)) { out.push(whole); last = i + whole.length; continue; }
    out.push(<mark key={k++} className={cls}>{whole}</mark>);
    last = i + whole.length;
  }
  if (last < rest.length) out.push(rest.slice(last));
  return out;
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

