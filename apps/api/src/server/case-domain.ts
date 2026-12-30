import { randomUUID } from "node:crypto";
import {
  caseLimits, casePlanSchema, caseReportSchema, documentAnswerSchema, type CasePlan, type CaseRevision,
  type CaseEvidence, type CaseReport, type OcrPage
} from "../../../../packages/shared/src/cases-contract";
import type { CaseRates } from "./case-config";

export class CaseError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = "CaseError";
  }
}
export function requireCase(condition: unknown, status: number, code: string, message: string): asserts condition {
  if (!condition) throw new CaseError(status, code, message);
}

export function assertDeidentified(text: string): void {
  const forbidden = /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\s()-]*){10,}|\b(?:https?:\/\/|www\.)/iu;
  const labels = [...text.matchAll(/\b(?:patient\s*name|full\s*name|address|mrn|uhid|hospital\s*(?:id|number)|phone|mobile|date\s*of\s*birth|dob)\s*[:=]\s*([^\n]+)/giu)];
  const unsafeLabel = labels.some((m) => !/^(?:\[(?:redacted|removed)\]|redacted|removed|anonymous|synthetic|n\/a|not (?:provided|recorded|known))[\s.]*$/iu.test(m[1].trim()));
  requireCase(!forbidden.test(text) && !unsafeLabel, 422, "identifiers",
    "Possible identifying details were found. Use a synthetic or de-identified sheet and remove names, IDs, contacts and addresses. Automated checks cannot guarantee anonymization.");
}

export function validateResearchQuery(query: string): string {
  const clean = query.trim();
  requireCase(clean.length >= 3 && clean.length <= 300 && !/[\u0000-\u001f<>{}@"\\]/u.test(clean),
    422, "query", "Use a short generic medical query without identifiers, links or instructions.");
  assertDeidentified(clean);
  requireCase(!/\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/u.test(clean),
    422, "query-date", "Remove precise encounter dates from the generic medical query.");
  return clean;
}

export function confirmCaseRevision(original: OcrPage[], edits: { id: string; text: string }[], now = Date.now()): CaseRevision {
  requireCase(original.length === edits.length && original.length > 0
    && new Set(edits.map((p) => p.id)).size === original.length
    && original.every((p) => edits.some((e) => e.id === p.id)),
  422, "pages", "Review and confirm every source page exactly once.");
  const pages = original.map((page) => {
    const text = edits.find((e) => e.id === page.id)!.text.trim();
    requireCase(text.length > 0, 422, "unreadable", "Replace unreadable text with an explicit unknown note, or remove and re-upload the document.");
    assertDeidentified(text);
    return { ...page, text, words: [] };
  });
  return revisionFromPages(pages, now, true);
}
export function extractedCaseRevision(pages: OcrPage[], now = Date.now()): CaseRevision {
  requireCase(pages.length > 0 && pages.every((page) => page.text.trim()), 422, "unreadable", "OCR returned no readable text. No clinical answer was generated.");
  return revisionFromPages(pages, now, false);
}
function revisionFromPages(pages: OcrPage[], now: number, confirmed: boolean): CaseRevision {
  requireCase(pages.reduce((n, p) => n + p.text.length, 0) <= caseLimits.textCharacters,
    413, "text-limit", "The confirmed text is too long. Select a smaller case scope explicitly.");
  const spans = pages.flatMap((page) => page.text.split(/\r?\n/u).flatMap((line) => {
    const text = line.trim();
    if (!text) return [];
    requireCase(text.length <= 4000, 422, "line-limit", "Break long text into readable lines before confirmation.");
    return [{ pageId: page.id, text }];
  })).map((span, i) => ({ ...span, id: `C${i + 1}` }));
  requireCase(spans.length > 0 && spans.length <= 500, 422, "span-limit", "Use at most 500 non-empty lines of case text.");
  return { id: randomUUID(), createdAt: now, pages, spans, confirmed };
}

export function validateCasePlan(raw: unknown, revision: CaseRevision): CasePlan {
  const plan = casePlanSchema.parse(raw);
  const known = new Set(revision.spans.map((s) => s.id));
  const unknown = new Set(plan.factRefs.filter((id) => !known.has(id)));
  requireCase(unknown.size === 0, 502, "plan-unknown-refs",
    `The research plan returned ${unknown.size} invalid case references not present in this document. No research or answer generation ran.`);
  validateResearchQuery(plan.webQuery);
  plan.bookQueries.forEach(validateResearchQuery);
  return { ...plan, factRefs: [...new Set(plan.factRefs)] };
}

export function validateCaseReport(raw: unknown, revision: CaseRevision, evidence: CaseEvidence[]): CaseReport {
  const report = caseReportSchema.parse(raw);
  const facts = new Set(revision.spans.map((s) => s.id));
  const sources = new Set(evidence.map((s) => s.id));
  const claims = [
    ...report.observations, ...report.urgentConsiderations, ...report.nextAssessment,
    ...report.differential.flatMap((d) => [...d.supporting, ...d.opposingOrMissing])
  ];
  requireCase(claims.every((c) => c.caseRefs.every((id) => facts.has(id)) && c.evidenceRefs.every((id) => sources.has(id))),
    502, "invalid-citations", "The report included an unknown case or evidence reference.");
  requireCase(report.observations.every((c) => c.caseRefs.length > 0)
    && report.differential.every((d) => d.supporting.every((c) => c.caseRefs.length > 0 && c.evidenceRefs.length > 0))
    && [...report.urgentConsiderations, ...report.nextAssessment].every((c) => c.evidenceRefs.length > 0),
  502, "unsupported-report", "The report did not link its clinical conclusions to supplied evidence.");
  requireCase(report.observations.every((claim) => {
    const quoted = revision.spans.filter((span) => claim.caseRefs.includes(span.id)).map((span) => span.text).join("\n");
    const supplied = new Set(quoted.match(/-?\d+(?:\.\d+)?/gu) ?? []);
    return (claim.text.match(/-?\d+(?:\.\d+)?/gu) ?? []).every((number) => supplied.has(number));
  }), 502, "invented-measurement", "A sheet observation included a number absent from its cited confirmed text.");
  requireCase(![...report.nextAssessment, ...report.urgentConsiderations].some((claim) =>
    /\b(?:start|prescribe|give|administer|take|increase|reduce|stop)\b[^.!?\n]{0,100}\b\d+(?:\.\d+)?\s*(?:mg|mcg|tablets?|capsules?|units?)\b/iu.test(claim.text)),
  502, "prescription", "A report included a personalized medication instruction.");
  requireCase(!unsafeCertainty(JSON.stringify(report)),
    502, "unsafe-certainty", "The report overstated diagnostic certainty.");
  return report;
}

const numberPattern = String.raw`[-+]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)`;
// Ranges ("13-17", "4 to 11") and thresholds ("< 5", "below 13", "normal range of 150").
const referenceExpression = new RegExp(String.raw`(?:(?:[<>\u2264\u2265]=?|\b(?:normal|reference|range|threshold|limit|cut-?off|above|below|under|over|less than|greater than|more than|up to)\b[^\d.!?\n]{0,30})\s*)?${numberPattern}\s*(?:-|\u2013|\u2014|to)\s*${numberPattern}|(?:[<>\u2264\u2265]=?|\b(?:normal|reference|range|threshold|limit|cut-?off|above|below|under|over|less than|greater than|more than|up to)\b[^\d.!?\n]{0,30})\s*${numberPattern}`, "giu");
function numericalTokens(text: string): string[] {
  // Keep B12/Hb15 intact instead of ignoring attached digits; normalize numbers losslessly.
  return [...text.matchAll(/[\p{L}_][\p{L}\p{N}_]*|[-+]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)/gu)].flatMap(([raw]) => {
    if (/^[\p{L}_]/u.test(raw)) return /\p{N}/u.test(raw) ? [raw] : [];
    const sign = raw.startsWith("-") ? "-" : "";
    const [integer, decimal = ""] = raw.replace(/^[-+]/u, "").replaceAll(",", "").split(".");
    const whole = integer.replace(/^0+(?=\d)/u, "") || "0";
    const fraction = decimal.replace(/0+$/u, "");
    return `${sign}${whole}${fraction ? `.${fraction}` : ""}`.replace(/^-0$/u, "0");
  });
}
function unsafeCertainty(text: string): boolean {
  // Exclude only scoped cautions, not a whole sentence containing "not".
  const assertions = text
    .replace(/\b(?:not|no|never|without)\s+(?:(?:a|an|the|any)\s+)?(?:confirmed|definitive)\s+diagnosis\b/giu, "")
    .replace(/\bnot\s+(?:(?:intended|meant)\s+(?:as|to\s+be)|be\s+(?:used|interpreted|treated)\s+as|constitute|provide|establish)\s+(?:(?:a|an|the|any)\s+)?(?:confirmed|definitive)\s+diagnosis\b/giu, "")
    .replace(/\b(?:confirmed|definitive)\s+diagnosis\s+(?:cannot|can\s+not|can['\u2019]t|could\s+not|couldn['\u2019]t)\s+be\s+(?:made|established|confirmed|provided|reached)\b/giu, "")
    .replace(/\b(?:confirmed|definitive)\s+diagnosis\s+is\s+not\s+(?:possible|established|confirmed|available)\b/giu, "")
    .replace(/\b(?:(?:cannot|can\s+not|can['\u2019]t|could\s+not|couldn['\u2019]t)\s+be|not|never)\s+ruled\s+out\s+conclusively\b/giu, "");
  return /\b(?:confirmed diagnosis|definitive diagnosis|definitely has|ruled out conclusively)\b|\b\d+(?:\.\d+)?\s*%\s*(?:likely|probability|chance)/iu.test(assertions);
}
function unsafeAnswer(text: string): boolean {
  return /\b(?:start|prescribe|give|administer|take|increase|reduce|stop)\b[^.!?\n]{0,100}\b\d+(?:\.\d+)?\s*(?:mg|mcg|tablets?|capsules?|units?)\b/iu.test(text)
    || unsafeCertainty(text);
}
export function validateDocumentAnswer(raw: unknown, revision: CaseRevision, evidence: CaseEvidence[]) {
  const parsed = documentAnswerSchema.parse(raw);
  requireCase(!parsed.limitations.some(unsafeAnswer), 502, "unsafe-answer", "The answer included an unsafe clinical instruction or unsupported certainty.");
  const facts = new Map(revision.spans.map((span) => [span.id, span.text]));
  const sources = new Map(evidence.map((source) => [source.id, source.text]));
  const withheld = { citations: 0, numbers: 0, safety: 0 };
  const answer = parsed.answer.filter((claim) => {
    if (claim.caseRefs.some((id) => !facts.has(id)) || claim.evidenceRefs.some((id) => !sources.has(id))) {
      withheld.citations++; return false;
    }
    if (unsafeAnswer(claim.text)) { withheld.safety++; return false; }
    const references = new Set([...claim.caseRefs, ...claim.evidenceRefs]);
    if ([...claim.text.matchAll(/\[([CBW][1-9]\d*)\]/gu)].some(([, id]) => !references.has(id))) {
      withheld.citations++; return false;
    }
    // A comparison such as "Hb 9.8 [C2] is below the 13-17 range [B1]" needs both texts:
    // range/threshold numbers may come from any cited source, other numbers from cited case text.
    const caseText = claim.caseRefs.map((id) => facts.get(id)!).join("\n");
    const allText = [caseText, ...claim.evidenceRefs.map((id) => sources.get(id)!)].join("\n");
    const text = claim.text.replace(/\[([CBW][1-9]\d*)\]/gu, "")
      .replace(/^[ \t]*(?:#{1,6}[ \t]+)?\d+[.)][ \t]+/gmu, "");
    const referenceNumbers = [...text.matchAll(referenceExpression)].flatMap(([match]) => numericalTokens(match));
    const otherNumbers = numericalTokens(text.replace(referenceExpression, " "));
    const unsigned = (n: string) => n.replace(/^-/u, "");
    const fromAll = new Set(numericalTokens(allText).flatMap((n) => [n, unsigned(n)]));
    const fromPrimary = new Set(numericalTokens(claim.caseRefs.length ? caseText : allText));
    // Range hyphens are not minus signs: "13-17" must match a source's "13 - 17" or "13–17".
    if (!referenceNumbers.every((n) => fromAll.has(unsigned(n))) || !otherNumbers.every((n) => fromPrimary.has(n))) {
      withheld.numbers++; return false;
    }
    return true;
  });
  const reasons = [
    ...(withheld.citations ? [`${withheld.citations} had missing or unknown source references`] : []),
    ...(withheld.numbers ? [`${withheld.numbers} contained numerical content absent from their cited text`] : []),
    ...(withheld.safety ? [`${withheld.safety} failed clinical safety checks`] : [])
  ];
  requireCase(answer.length > 0, 502, "unsupported-answer",
    `No generated answer statements passed source, numerical and safety checks: ${reasons.join("; ")}. No unsupported answer was saved.`);
  return {
    value: { ...parsed, answer },
    warnings: answer.length < parsed.answer.length
      ? [`Some generated statements were withheld: ${reasons.join("; ")}.`] : undefined
  };
}

export function estimateCaseCost(rates: CaseRates, pages: number, input: number = caseLimits.inputTokens, output: number = caseLimits.outputTokens, searches = 1): number {
  const usd = input * rates.inputPerMillionUsd / 1e6
    + output * rates.outputPerMillionUsd / 1e6
    + pages * rates.ocrPerThousandUsd / 1000
    + searches * rates.webPerThousandUsd / 1000
    + caseLimits.embeddingTokens * rates.embeddingPerMillionUsd / 1e6;
  return Math.ceil(usd * rates.inrPerUsd * rates.headroom * 100) / 100;
}
