import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assertDeidentified, confirmCaseRevision, estimateCaseCost, validateCasePlan, validateCaseReport, validateDocumentAnswer, validateResearchQuery } from "../apps/api/src/server/case-domain";
import { caseReportSchema, validateCaseFiles, type CaseFile, type OcrPage } from "@pluto/shared/cases-contract";
import { documentAnswerSection } from "../apps/frontend/web/src/components/case-report";

const page: OcrPage = { id: "page-one", fileId: randomUUID(), page: 1, text: "Hb 8.5 g/dL\nNo fever reported", handwritten: true, words: [] };
const revision = () => confirmCaseRevision([page], [{ id: page.id, text: page.text }], 100);
describe("case review, provenance and spending boundaries", () => {
  it("preserves corrected numbers and negation while rejecting skipped or duplicate pages", () => {
    expect(revision().spans.map((s) => s.text)).toEqual(["Hb 8.5 g/dL", "No fever reported"]);
    expect(() => confirmCaseRevision([page], [])).toThrow("every source page");
    expect(() => confirmCaseRevision([page, { ...page, id: "second" }], [{ id: page.id, text: "A" }, { id: page.id, text: "B" }])).toThrow("every source page");
  });
  it.each(["Patient name: Real Name", "UHID: AB12345", "reader@example.com", "Mobile: +91 98765 43210"])("blocks obvious identifiers before processing: %s", (text) => {
    expect(() => assertDeidentified(text)).toThrow("identifying details");
  });
  it("permits explicitly redacted labels and ordinary clinical values, not URLs in research", () => {
    expect(() => assertDeidentified("Patient name: [REDACTED]\nHb 8.5 g/dL\nType 2 diabetes")).not.toThrow();
    expect(() => validateResearchQuery("anemia site:https://untrusted.example")).toThrow();
    expect(() => validateResearchQuery("anemia assessment 2026-12-17")).toThrow("encounter dates");
  });
  it("rejects invented planner references without relying on model-copied quotations", () => {
    expect(() => validateCasePlan({ factRefs: ["C9"], bookQueries: ["anemia diagnosis"], webQuery: "anemia evaluation", missingInformation: [] }, revision())).toThrow("invalid case references");
  });
  it("deduplicates known planner references without changing their order or mutating the response", () => {
    const raw = { factRefs: ["C2", "C1", "C2", "C1"], bookQueries: ["anemia assessment"], webQuery: "anemia evaluation", missingInformation: [] };
    expect(validateCasePlan(raw, revision())).toEqual({ ...raw, factRefs: ["C2", "C1"] });
    expect(raw.factRefs).toEqual(["C2", "C1", "C2", "C1"]);
  });
  it("refuses a clinical report whose citations merely look well-formed", () => {
    const claim = { text: "Anemia needs assessment.", caseRefs: ["C1"], evidenceRefs: ["B9"] };
    expect(() => validateCaseReport({ observations: [claim], differential: [], urgentConsiderations: [], nextAssessment: [], limitations: ["Clinical review is needed."] }, revision(), [])).toThrow("unknown case or evidence");
  });
  it.each(["observation", "support-case", "support-evidence", "urgent", "assessment"])("requires %s citations in the structured-output contract itself", (missing) => {
    const claim = () => ({ text: "Synthetic cited claim.", caseRefs: ["C1"], evidenceRefs: ["B1"] });
    const report = {
      observations: [claim()], differential: [{ possibility: "Synthetic possibility", supporting: [claim()], opposingOrMissing: [] }],
      urgentConsiderations: [claim()], nextAssessment: [claim()], limitations: ["Synthetic contract check."]
    };
    expect(caseReportSchema.safeParse(report).success).toBe(true);
    if (missing === "observation") report.observations[0].caseRefs = [];
    if (missing === "support-case") report.differential[0].supporting[0].caseRefs = [];
    if (missing === "support-evidence") report.differential[0].supporting[0].evidenceRefs = [];
    if (missing === "urgent") report.urgentConsiderations[0].evidenceRefs = [];
    if (missing === "assessment") report.nextAssessment[0].evidenceRefs = [];
    expect(caseReportSchema.safeParse(report).success).toBe(false);
  });
  it("enforces combined upload totals rather than each document separately", () => {
    const file = (pages: number): CaseFile => ({ id: randomUUID(), kind: "pdf", mime: "application/pdf", bytes: 100, pages, sha256: "a".repeat(64) });
    expect(() => validateCaseFiles([file(6), file(6)])).toThrow("ten pages combined");
    const photo = { ...file(1), kind: "photo" as const, mime: "image/png" as const, bytes: 14 * 1024 * 1024 };
    expect(() => validateCaseFiles([photo, { ...photo, id: randomUUID() }])).toThrow("25 MB total");
    expect(() => validateCaseFiles([{ ...photo, bytes: 100, uploadedBytes: 14 * 1024 * 1024 }, { ...photo, bytes: 100, uploadedBytes: 14 * 1024 * 1024 }])).toThrow("25 MB total");
  });
  it("rejects invented measurements and personalized dose instructions without rejecting a supplied decimal", () => {
    const base = { observations: [{ text: "Hb 8.5 g/dL is reported.", caseRefs: ["C1"], evidenceRefs: [] }], differential: [], urgentConsiderations: [], nextAssessment: [], limitations: ["Clinician review required."] };
    expect(() => validateCaseReport(base, revision(), [])).not.toThrow();
    expect(() => validateCaseReport({ ...base, observations: [{ ...base.observations[0], text: "Hb 15 g/dL." }] }, revision(), [])).toThrow("number absent");
    expect(() => validateCaseReport({ ...base, nextAssessment: [{ text: "Start ferrous sulfate 200 mg daily.", caseRefs: [], evidenceRefs: ["B1"] }] }, revision(),
      [{ id: "B1", kind: "book", title: "Synthetic evidence", text: "Synthetic evidence." }])).toThrow("medication instruction");
  });
  it("accepts focused cited answers without full report sections or mistaking citation/biomarker digits for measurements", () => {
    const source = { ...page, text: "Hb 8.5 g/dL\nVitamin B12 result not recorded" };
    const reviewed = confirmCaseRevision([source], [{ id: source.id, text: source.text }]);
    const answer = {
      answer: [
        { text: "Hb 8.50 g/dL is reported [C1].", caseRefs: ["C1"], evidenceRefs: [] },
        { text: "The vitamin B12 result is not recorded.", caseRefs: ["C2"], evidenceRefs: [] }
      ],
      limitations: ["OCR requires review."]
    };
    expect(validateDocumentAnswer(answer, reviewed, [])).toEqual({ value: answer, warnings: undefined });
  });
  it.each([
    "More information would help clarify your question.",
    "It would be premature to draw a firm conclusion from this information alone.",
    "Which aspect would you like explained in more detail?"
  ])("allows uncited reasoning or clarification without falsely marking the answer partial: %s", (text) => {
    const value = { answer: [{ text, caseRefs: [], evidenceRefs: [] }], limitations: ["Clinical review is needed."] };
    expect(validateDocumentAnswer(value, revision(), [])).toEqual({ value, warnings: undefined });
  });
  it("does not mistake Markdown list and heading numbers for unsupported clinical measurements", () => {
    const value = { answer: [
      { text: "1. More history would help.\n2) What would you like clarified?", caseRefs: [], evidenceRefs: [] },
      { text: "## 3. Reported findings\nHb 8.5 g/dL is reported.", caseRefs: ["C1"], evidenceRefs: [] }
    ], limitations: ["Clinical review is needed."] };
    expect(validateDocumentAnswer(value, revision(), [])).toEqual({ value, warnings: undefined });
  });
  it("presents a saved document answer like an ordinary chat answer with citation chips and Markdown limitations", () => {
    const section = documentAnswerSection({
      id: randomUUID(), revisionId: randomUUID(), createdAt: 1, question: "q", model: "m", promptVersion: "v", inputTokens: 0, outputTokens: 0, complete: true,
      report: { answer: [
        { text: "Hb 8.5 g/dL is reported [C1].", caseRefs: ["C1"], evidenceRefs: [] },
        { text: "### Interpretation\n\n- Low values need context.", caseRefs: ["C1"], evidenceRefs: ["B1", "W1"] }
      ], limitations: ["OCR\nrequires review."] },
      evidence: [
        { id: "B1", kind: "book", title: "Book", text: "x".repeat(700), physicalPage: 4 },
        { id: "W1", kind: "web", title: "Summary", text: "Summary.", contentKind: "search-summary",
          webSources: [{ title: "NHS", url: "https://www.nhs.uk/a" }, { title: "WHO", url: "https://www.who.int/b" }] }
      ],
      sourceWarnings: ["Web research was unavailable."]
    });
    expect(section?.text).toBe("Hb 8.5 g/dL is reported.\n\n### Interpretation\n\n- Low values need context. [B1] [W1]\n\n### Limitations\n\n- OCR requires review.");
    expect(section?.sources.map((s) => [s.kind, s.id, s.title])).toEqual([["books", "B1", "Book"], ["web", "W1", "NHS"], ["web", "W1.2", "WHO"]]);
    expect(section?.sources[0]).toMatchObject({ physicalPage: 4 });
    expect(section?.sources[0].kind === "books" && section.sources[0].excerpt?.length).toBe(600);
    expect(section).toMatchObject({ kind: "combined", status: "complete", notice: "Web research was unavailable." });
  });
  it("retains content-free rejection counts when no answer statements survive", () => {
    const value = { answer: [
      { text: "Private rejected text canary.", caseRefs: ["C99"], evidenceRefs: [] },
      { text: "Hb 15 g/dL is reported.", caseRefs: ["C1"], evidenceRefs: [] },
      { text: "The patient definitely has anemia.", caseRefs: [], evidenceRefs: [] }
    ], limitations: ["Clinical review is needed."] };
    expect(() => validateDocumentAnswer(value, revision(), [])).toThrow(/1 had missing or unknown source references; 1 contained numerical content absent from their cited text; 1 failed clinical safety checks/u);
    expect(() => validateDocumentAnswer(value, revision(), [])).not.toThrow(/Private rejected text canary|C99/u);
  });
  it.each(["measurement", "attached-measurement", "citation", "uncited-measurement", "prescription", "certainty"])("withholds a failed %s claim without losing a supported answer", (failure) => {
    const supported = { text: "Hb 8.5 g/dL is reported.", caseRefs: ["C1"], evidenceRefs: [] };
    const rejected = { ...supported, text: "Hb 15 g/dL is reported.", evidenceRefs: ["B1"] };
    if (failure === "attached-measurement") rejected.text = "Hb15 g/dL is reported.";
    if (failure === "citation") rejected.caseRefs = ["C9"];
    if (failure === "uncited-measurement") { rejected.caseRefs = []; rejected.evidenceRefs = []; }
    if (failure === "prescription") rejected.text = "Start ferrous sulfate 200 mg daily.";
    if (failure === "certainty") rejected.text = "The patient definitely has anemia.";
    const result = validateDocumentAnswer({ answer: [supported, rejected], limitations: ["Clinical review is needed."] }, revision(),
      [{ id: "B1", kind: "book", title: "Synthetic reference", text: "General reference values include 15 g/dL and 200 mg." }]);
    expect(result.value.answer).toEqual([supported]);
    expect(result.warnings).toEqual([expect.stringContaining("statements were withheld")]);
  });
  it("keeps general reference numbers separate from patient values and refuses an entirely unsupported answer", () => {
    const claim = { text: "A general reference lists 15 g/dL.", caseRefs: [], evidenceRefs: ["B1"] };
    const evidence = [{ id: "B1", kind: "book" as const, title: "Synthetic reference", text: "A general reference lists 15 g/dL." }];
    const answer = { answer: [claim], limitations: ["This is general reference information, not a patient finding."] };
    expect(validateDocumentAnswer(answer, revision(), evidence).value).toEqual(answer);
    expect(() => validateDocumentAnswer({ ...answer, answer: [{ ...claim, text: "The patient has Hb 15 g/dL.", caseRefs: ["C1"] }] }, revision(), evidence))
      .toThrow("No generated answer statements passed");
    expect(() => validateDocumentAnswer({ ...answer, limitations: ["Start ferrous sulfate 200 mg daily."] }, revision(), evidence)).toThrow("unsafe clinical");
  });
  it("accepts a lab value compared with a cited reference range without borrowing patient values", () => {
    const evidence = [{ id: "B1", kind: "book" as const, title: "Synthetic reference", text: "Adult haemoglobin reference: 13 - 17 g/dL; ferritin below 30 suggests deficiency; 15 g/dL is typical. Platelet reference range 150-450 \u00d7 10^9/L. Potassium threshold < 5 mmol/L." }];
    const platelets = { ...page, text: "Hb 8.5 g/dL\nPlatelets 125 G/L" };
    const reviewed = confirmCaseRevision([platelets], [{ id: platelets.id, text: platelets.text }]);
    const accepted = [
      "Hb 8.5 g/dL is below the general reference range of 13-17 g/dL.",
      "Hb 8.5 g/dL is under the reference range 13\u201317 g/dL, and a ferritin threshold of 30 would suggest deficiency.",
      "Platelets 125 G/L [C2] are below the general reference range of 150-450 \u00d7 10^9/L."
    ].map((text, index) => ({ text, caseRefs: [index === 2 ? "C2" : "C1"], evidenceRefs: ["B1"] }));
    const value = { answer: accepted, limitations: ["Clinical review is needed."] };
    expect(validateDocumentAnswer(value, reviewed, evidence)).toEqual({ value, warnings: undefined });
    for (const text of [
      "The patient has Hb 15 g/dL.",
      "Hb 8.5 g/dL is below the 12-16 g/dL range.",
      "The patient's Hb is normal at 15 g/dL.",
      "Hb fell from 15 to 8.5 g/dL.",
      "Hb 8.5 g/dL is below the general reference range 13-30 g/dL."
    ]) {
      expect(() => validateDocumentAnswer({ ...value, answer: [{ ...accepted[0], text }] }, reviewed, evidence))
        .toThrow("numerical content absent");
    }
    expect(() => validateDocumentAnswer({ ...value, answer: [{ text: "General reference threshold: < -5 mmol/L.", caseRefs: [], evidenceRefs: ["B1"] }] }, reviewed, evidence))
      .toThrow("numerical content absent");
  });
  it.each(["Normal HbA1c is 4-6%.", "CA19-9: 20 U/mL.", "Normal HbA1c range is 4-6%."])("does not split alphanumeric identifiers in cited evidence: %s", (text) => {
    const value = { answer: [{ text, caseRefs: [], evidenceRefs: ["B1"] }], limitations: ["Clinical review is needed."] };
    expect(validateDocumentAnswer(value, revision(), [{ id: "B1", kind: "book", title: "Synthetic reference", text }]))
      .toEqual({ value, warnings: undefined });
  });
  it.each([
    "This is not a definitive diagnosis.",
    "There is no confirmed diagnosis.",
    "This should not be used as a definitive diagnosis.",
    "This does not constitute a confirmed diagnosis.",
    "This is not intended as a definitive diagnosis.",
    "A definitive diagnosis cannot be made from this text.",
    "A definitive diagnosis is not possible from unreviewed OCR.",
    "Urgent illness cannot be ruled out conclusively."
  ])("accepts a scoped caution without a safety warning: %s", (limitation) => {
    const value = { answer: [{ text: "Hb 8.5 g/dL is reported.", caseRefs: ["C1"], evidenceRefs: [] }], limitations: [limitation] };
    expect(validateDocumentAnswer(value, revision(), [])).toEqual({ value, warnings: undefined });
  });
  it.each([
    "The definitive diagnosis is anemia.",
    "Urgent illness has been ruled out conclusively.",
    "This is not only a definitive diagnosis.",
    "No fever was reported. The definitive diagnosis is anemia.",
    "This is not a definitive diagnosis, but the patient definitely has anemia.",
    "This is not a definitive diagnosis. Start ferrous sulfate 200 mg daily."
  ])("still rejects unsafe assertions beside or instead of cautions: %s", (limitation) => {
    const value = { answer: [{ text: "Hb 8.5 g/dL is reported.", caseRefs: ["C1"], evidenceRefs: [] }], limitations: [limitation] };
    expect(() => validateDocumentAnswer(value, revision(), [])).toThrow("unsafe clinical");
  });
  it("uses the same negation-aware certainty check for legacy clinical reports", () => {
    const report = {
      observations: [{ text: "Hb 8.5 g/dL is reported.", caseRefs: ["C1"], evidenceRefs: [] }],
      differential: [], urgentConsiderations: [], nextAssessment: [],
      limitations: ["This is not a definitive diagnosis. Urgent illness cannot be ruled out conclusively."]
    };
    expect(() => validateCaseReport(report, revision(), [])).not.toThrow();
    expect(() => validateCaseReport({ ...report, limitations: ["This is not only a definitive diagnosis."] }, revision(), [])).toThrow("diagnostic certainty");
  });
  it("reserves reasoning output and headroom without assuming cache discounts", () => {
    const rates = { version: "fixture", validUntil: "2099-01-01T00:00:00Z", inputPerMillionUsd: .25, outputPerMillionUsd: 2, ocrPerThousandUsd: 1.5, webPerThousandUsd: 7, embeddingPerMillionUsd: .02, inrPerUsd: 90, headroom: 1.15 };
    expect(estimateCaseCost(rates, 10)).toBe(4.77);
    expect(estimateCaseCost({ ...rates, outputPerMillionUsd: 20 }, 10)).toBeGreaterThan(5);
  });
});
