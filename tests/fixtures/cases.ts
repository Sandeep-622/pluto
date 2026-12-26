import { randomUUID } from "node:crypto";
import { CaseStore, type CaseBackend, type CaseRecord, type VersionedCase } from "../../apps/api/src/server/case-store";
import { CaseService, type CaseServices } from "../../apps/api/src/server/case-service";
import type { CaseProviders } from "../../apps/api/src/server/case-config";
import type { CasePlan, CaseReport, DocumentAnswer } from "@pluto/shared/cases-contract";
import { validateDocumentAnswer } from "../../apps/api/src/server/case-domain";

export class MemoryCaseBackend implements CaseBackend {
  records = new Map<string, VersionedCase>();
  blobs = new Map<string, Uint8Array>();
  queued: { caseId: string; jobId: string }[] = [];
  reservations = new Map<string, number>();
  enqueueFails = false;
  slot?: { jobId: string; until: number };
  async get(id: string) { const value = this.records.get(id); return value ? structuredClone(value) : undefined; }
  async create(record: CaseRecord) {
    if (this.records.has(record.id)) return false;
    this.records.set(record.id, { record: structuredClone(record), etag: "1" }); return true;
  }
  async replace(record: CaseRecord, etag: string) {
    if (this.records.get(record.id)?.etag !== etag) return false;
    this.records.set(record.id, { record: structuredClone(record), etag: String(Number(etag) + 1) }); return true;
  }
  async *list(filter: { ownerId?: string; review?: boolean } = {}) {
    for (const value of this.records.values()) {
      if (filter.ownerId && filter.ownerId !== value.record.ownerId || filter.review && !value.record.review) continue;
      yield structuredClone(value);
    }
  }
  async put(key: string, value: Uint8Array) { if (this.blobs.has(key)) return false; this.blobs.set(key, Uint8Array.from(value)); return true; }
  async read(key: string) { return this.blobs.get(key); }
  async remove(key: string) { this.blobs.delete(key); }
  async *keys(prefix: string) { for (const key of this.blobs.keys()) if (key.startsWith(prefix)) yield key; }
  async enqueue(caseId: string, jobId: string) { if (this.enqueueFails) throw new Error("Queue unavailable"); this.queued.push({ caseId, jobId }); }
  async reserve(caseId: string, jobId: string, _userId: string, inr: number) { this.reservations.set(`${caseId}:${jobId}`, inr); }
  async claimSlot(jobId: string, now: number) { if (this.slot && this.slot.until > now) return false; this.slot = { jobId, until: now + 200000 }; return true; }
  async releaseSlot(jobId: string) { if (this.slot?.jobId === jobId) this.slot = undefined; }
  async pruneReservations() {}
}
export const fixtureCasePlan: CasePlan = { factRefs: ["C1"], bookQueries: ["anemia assessment"], webQuery: "anemia evaluation", missingInformation: ["Other clinical findings are not supplied."] };
export const fixtureCaseReport: CaseReport = {
  observations: [{ text: "The sheet reports Hb 8.5 g/dL.", caseRefs: ["C1"], evidenceRefs: [] }],
  differential: [{ possibility: "Anemia requires clinician assessment", supporting: [{ text: "The supplied value requires interpretation in clinical context.", caseRefs: ["C1"], evidenceRefs: ["B1", "W1"] }], opposingOrMissing: [] }],
  urgentConsiderations: [], nextAssessment: [],
  limitations: ["Synthetic engineering fixture, not a medical-quality evaluation."]
};
export const fixtureDocumentAnswer: DocumentAnswer = {
  answer: [
    { text: "The sheet reports Hb 8.5 g/dL.", caseRefs: ["C1"], evidenceRefs: [] },
    { text: "The supplied value needs interpretation in clinical context, not a diagnosis from the sheet alone.", caseRefs: ["C1"], evidenceRefs: ["B1", "W1"] }
  ],
  limitations: [
    "Synthetic engineering fixture, not a medical-quality evaluation.",
    "This is not a definitive diagnosis. Urgent illness cannot be ruled out conclusively."
  ]
};
export const fixtureCaseProviders = {
  CASE_OCR_ENDPOINT: "https://ocr.example.test", CASE_OCR_API_KEY: "test-only-key",
  CASE_REASONING_DEPLOYMENT: "fixture-reasoner", AZURE_OPENAI_ENDPOINT: "https://model.example.test", AZURE_OPENAI_API_KEY: "test-only-key",
  AZURE_SEARCH_ENDPOINT: "https://search.example.test", AZURE_SEARCH_API_KEY: "test-only-key", AZURE_SEARCH_INDEX: "fixture",
  AZURE_SEARCH_API_VERSION: "2026-08-01-preview",
  CASE_ENFORCE_BUDGETS: "true",
  CASE_DAILY_ALLOWANCE_INR: 50, CASE_USER_DAILY_ALLOWANCE_INR: 10,
  rates: { version: "fixture", validUntil: "2099-01-01T00:00:00Z", inputPerMillionUsd: .25, outputPerMillionUsd: 2, ocrPerThousandUsd: 1.5, webPerThousandUsd: 7, embeddingPerMillionUsd: .02, inrPerUsd: 90, headroom: 1.15 }
} satisfies CaseProviders;
export const fixtureCaseServices: CaseServices = {
  providers: () => structuredClone(fixtureCaseProviders),
  ocrCredentials: () => fixtureCaseProviders, enabled: () => true,
  validateFile: async (bytes) => ({ bytes: Uint8Array.from(bytes), kind: "photo", mime: "image/png", pages: 1, sha256: "a".repeat(64) }),
  submitOcr: async () => "https://ocr.example.test/documentintelligence/documentModels/prebuilt-read/analyzeResults/abc?api-version=2024-11-30",
  pollOcr: async (_operation, file) => Array.from({ length: file.pages }, (_, index) => ({
    id: `${file.id}:${index + 1}`, fileId: file.id, page: index + 1, text: "Hb 8.5 g/dL\nNo fever reported", handwritten: true, words: []
  })),
  deleteOcr: async () => undefined,
  model: async (request) => {
    if (request.kind === "answer") {
      const answer = structuredClone(fixtureDocumentAnswer);
      for (const claim of answer.answer) claim.evidenceRefs = claim.evidenceRefs.filter((id) => request.evidence?.some((source) => source.id === id));
      return { ...validateDocumentAnswer(answer, request.revision, request.evidence ?? []), usage: { inputTokens: 200, outputTokens: 150 } };
    }
    const report = structuredClone(fixtureCaseReport);
    if (request.kind === "report") for (const item of report.differential) {
      for (const claim of item.supporting) claim.evidenceRefs = claim.evidenceRefs.filter((id) => request.evidence?.some((source) => source.id === id));
    }
    return { value: request.kind === "plan" ? structuredClone(fixtureCasePlan) : report, usage: { inputTokens: 200, outputTokens: 150 } };
  },
  books: async () => [{ id: "B1", kind: "book", title: "Synthetic book fixture", text: "Synthetic assessment reference." }],
  web: async () => ({
    evidence: [{ id: "W1", kind: "web", title: "Synthetic web fixture", text: "Synthetic assessment reference.", contentKind: "search-summary",
      webSources: [{ title: "Synthetic NHS reference", url: "https://www.nhs.uk/conditions/iron-deficiency-anaemia/" }] }],
    usage: { inputTokens: 200, outputTokens: 150, searches: 1 }
  })
};
export const caseOwner = { id: "owner", reviewer: false };
export function caseFixture(overrides: Partial<CaseServices> = {}, removeReferences?: CaseStore["removeReferences"]) {
  const backend = new MemoryCaseBackend();
  const members = new Set(["owner"]);
  let now = Date.now();
  const store = new CaseStore(backend, async (id) => members.has(id), () => now, removeReferences);
  const service = new CaseService(store, { ...fixtureCaseServices, ...overrides });
  const create = async () => {
    const record = await store.create(caseOwner, randomUUID());
    await service.upload(record.id, caseOwner, randomUUID(), Buffer.from("synthetic image"));
    return record.id;
  };
  const ocr = async (id: string) => {
    const jobId = randomUUID();
    await service.startOcr(id, caseOwner, jobId); await service.work(id, jobId);
  };
  const plan = async (id: string) => {
    const pages = (await store.view(id, caseOwner)).ocr.map(({ id: pageId, text }) => ({ id: pageId, text }));
    const requestId = randomUUID();
    await service.confirm(id, caseOwner, { pages, requestId }); await service.work(id, requestId);
  };
  const analyze = async (id: string) => {
    const requestId = randomUUID();
    await service.analyze(id, caseOwner, { requestId, query: "anemia evaluation", question: "" });
    await service.work(id, requestId); await service.work(id, requestId);
    return requestId;
  };
  return { backend, members, store, service, create, ocr, plan, analyze, advance: (ms: number) => { now += ms; } };
}
