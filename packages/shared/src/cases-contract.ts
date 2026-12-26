import { config, z } from "zod";

config({ jitless: true });

export const caseLimits = {
  photos: 5, pdfs: 1, pages: 10, bytes: 25 * 1024 * 1024,
  textCharacters: 40_000, retentionDays: 30, groups: 10,
  inputTokens: 32_000, outputTokens: 8_000, embeddingTokens: 2000, searches: 1, allowanceInr: 5
} as const;
export const documentChatLimits = { searches: 5, allowanceInr: 10 } as const;
export const caseModelOutputLimits = { plan: 1600, web: 1600, report: 6400, answer: 6400 } as const;

export const caseIdSchema = z.string().uuid();
export const caseStatusSchema = z.enum([
  "draft", "ocr", "review", "planning", "query-review", "research",
  "complete", "incomplete", "failed", "cancelled", "deleting"
]);
export type CaseStatus = z.infer<typeof caseStatusSchema>;
export const caseFileSchema = z.object({
  id: caseIdSchema, kind: z.enum(["photo", "pdf"]),
  mime: z.enum(["image/jpeg", "image/png", "application/pdf"]),
  bytes: z.number().int().positive().max(caseLimits.bytes),
  uploadedBytes: z.number().int().positive().max(caseLimits.bytes).optional(),
  inputSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  pages: z.number().int().min(1).max(caseLimits.pages),
  sha256: z.string().regex(/^[a-f0-9]{64}$/)
}).strict();
export type CaseFile = z.infer<typeof caseFileSchema>;

export const ocrPageSchema = z.object({
  id: z.string().max(80), fileId: caseIdSchema, page: z.number().int().positive(),
  text: z.string().max(caseLimits.textCharacters),
  handwritten: z.boolean(),
  words: z.array(z.object({
    start: z.number().int().nonnegative(), length: z.number().int().positive(),
    confidence: z.number().min(0).max(1),
    bounds: z.object({
      x: z.number().min(0).max(1), y: z.number().min(0).max(1),
      width: z.number().min(0).max(1), height: z.number().min(0).max(1)
    }).strict().optional()
  }).strict()).max(12_000)
}).strict();
export type OcrPage = z.infer<typeof ocrPageSchema>;

export const caseSpanSchema = z.object({
  id: z.string().regex(/^C[1-9]\d*$/), pageId: z.string().max(80),
  text: z.string().min(1).max(4000)
}).strict();
export type CaseSpan = z.infer<typeof caseSpanSchema>;
export const caseRevisionSchema = z.object({
  id: caseIdSchema, createdAt: z.number(), pages: z.array(ocrPageSchema).min(1).max(caseLimits.pages),
  spans: z.array(caseSpanSchema).min(1).max(500),
  confirmed: z.boolean()
}).strict();
export type CaseRevision = z.infer<typeof caseRevisionSchema>;

export const casePlanSchema = z.object({
  factRefs: z.array(z.string().regex(/^C[1-9]\d*$/)).min(1).max(60),
  bookQueries: z.array(z.string().trim().min(3).max(300)).min(1).max(2),
  webQuery: z.string().trim().min(3).max(300),
  missingInformation: z.array(z.string().trim().min(1).max(250)).max(8)
}).strict();
export type CasePlan = z.infer<typeof casePlanSchema>;
export const caseEvidenceSchema = z.object({
  id: z.string().regex(/^[BW][1-9]\d*$/),
  kind: z.enum(["book", "web"]), title: z.string().min(1).max(500),
  text: z.string().min(1).max(4000),
  url: z.string().url().max(2048).optional(),
  populationScope: z.string().max(80).optional(),
  updatedAt: z.string().max(100).optional(),
  physicalPage: z.number().int().positive().optional(),
  bookId: z.string().max(150).optional(),
  sourceSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  crawledAt: z.string().max(100).optional(),
  contentKind: z.literal("search-summary").optional(),
  webSources: z.array(z.object({
    title: z.string().min(1).max(500), url: z.string().url().max(2048)
  }).strict()).min(1).max(8).optional()
}).strict();
export type CaseEvidence = z.infer<typeof caseEvidenceSchema>;
export const caseClaimSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  caseRefs: z.array(z.string().regex(/^C[1-9]\d*$/)).max(12),
  evidenceRefs: z.array(z.string().regex(/^[BW][1-9]\d*$/)).max(8)
}).strict();
const observationClaimSchema = caseClaimSchema.extend({
  caseRefs: z.array(caseClaimSchema.shape.caseRefs.element).min(1).max(12)
});
const requiredEvidenceRefs = z.array(caseClaimSchema.shape.evidenceRefs.element).min(1).max(8);
const supportingClaimSchema = observationClaimSchema.extend({
  evidenceRefs: requiredEvidenceRefs
});
const assessmentClaimSchema = caseClaimSchema.extend({
  evidenceRefs: requiredEvidenceRefs
});
export const caseReportSchema = z.object({
  observations: z.array(observationClaimSchema).min(1).max(12),
  differential: z.array(z.object({
    possibility: z.string().min(1).max(200),
    supporting: z.array(supportingClaimSchema).min(1).max(6),
    opposingOrMissing: z.array(caseClaimSchema).max(6)
  }).strict()).max(6),
  urgentConsiderations: z.array(assessmentClaimSchema).max(6),
  nextAssessment: z.array(assessmentClaimSchema).max(8),
  limitations: z.array(z.string().min(1).max(500)).min(1).max(8)
}).strict();
export type CaseReport = z.infer<typeof caseReportSchema>;
export const documentAnswerSchema = z.object({
  answer: z.array(caseClaimSchema).min(1).max(12),
  limitations: z.array(z.string().trim().min(1).max(500)).min(1).max(8)
}).strict();
export type DocumentAnswer = z.infer<typeof documentAnswerSchema>;
export const savedCaseReportSchema = z.object({
  id: caseIdSchema, revisionId: caseIdSchema, createdAt: z.number(),
  question: z.string().max(2000),
  report: z.union([caseReportSchema, documentAnswerSchema]), evidence: z.array(caseEvidenceSchema).max(20),
  model: z.string().max(150), promptVersion: z.string().max(50),
  inputTokens: z.number().nonnegative(), outputTokens: z.number().nonnegative(),
  searches: z.number().int().nonnegative().optional(),
  sourceWarnings: z.array(z.string().min(1).max(500)).max(3).optional(),
  estimatedInr: z.number().nonnegative().optional(),
  budgetEnforced: z.boolean().optional(),
  complete: z.boolean()
}).strict();
export type SavedCaseReport = z.infer<typeof savedCaseReportSchema>;

export const caseSummarySchema = z.object({
  id: caseIdSchema, isOwner: z.boolean(), status: caseStatusSchema,
  createdAt: z.number(), expiresAt: z.number(), fileCount: z.number().int(),
  groupIds: z.array(z.string().max(100)).max(caseLimits.groups),
  reviewShared: z.boolean(), reportCount: z.number().int().nonnegative(),
  notice: z.string().max(500).optional(),
  estimatedInr: z.number().nonnegative().optional(),
  requiresRedaction: z.boolean().optional(),
  extractedTextOnly: z.boolean().optional()
}).strict();
export type CaseSummary = z.infer<typeof caseSummarySchema>;
export const reviewNoteSchema = z.object({
  id: caseIdSchema, reportId: caseIdSchema, createdAt: z.number(),
  label: z.enum(["useful", "ocr-issue", "unsupported", "unsafe", "incomplete"]),
  note: z.string().trim().min(1).max(2000)
}).strict();
export type CaseReviewNote = z.infer<typeof reviewNoteSchema>;
export const caseViewSchema = z.object({
  summary: caseSummarySchema, files: z.array(caseFileSchema).max(6),
  ocr: z.array(ocrPageSchema).max(caseLimits.pages),
  revision: caseRevisionSchema.optional(), plan: casePlanSchema.optional(),
  revisions: z.array(caseRevisionSchema).max(20),
  reports: z.array(savedCaseReportSchema).max(20),
  notes: z.array(reviewNoteSchema).max(100),
  question: z.string().max(2000).optional()
}).strict();
export type CaseView = z.infer<typeof caseViewSchema>;

export const caseCreateSchema = z.object({
  originalOcrConsent: z.literal(true), lawfulUpload: z.literal(true), requestId: caseIdSchema
}).strict();
export const documentChatCreateSchema = z.object({
  requestId: caseIdSchema, conversationId: caseIdSchema,
  question: z.string().trim().min(1).max(2000),
  processingConsent: z.literal(true), lawfulUpload: z.literal(true),
  includeWeb: z.boolean()
}).strict();
export const caseRedactionPreviewSchema = z.object({
  file: caseFileSchema, pages: z.array(ocrPageSchema).min(1).max(caseLimits.pages)
}).strict();
export const caseConfirmSchema = z.object({
  pages: z.array(z.object({
    id: z.string().max(80), text: z.string().trim().min(1).max(caseLimits.textCharacters)
  }).strict()).min(1).max(caseLimits.pages),
  checkedAllPages: z.literal(true), requestId: caseIdSchema
}).strict();
export const caseAnalyzeSchema = z.object({
  query: z.string().trim().min(3).max(300), approved: z.literal(true),
  question: z.string().trim().max(1500).default(""),
  requestId: caseIdSchema
}).strict();
export const caseShareSchema = z.discriminatedUnion("scope", [
  z.object({
    scope: z.literal("group"), groupId: z.string().min(8).max(100),
    enabled: z.boolean(), futureMembersAcknowledged: z.literal(true)
  }).strict(),
  z.object({ scope: z.literal("review"), enabled: z.boolean(), deidentified: z.literal(true) }).strict()
]);
export const caseReviewInputSchema = reviewNoteSchema.omit({ id: true, createdAt: true });

export function caseDisplayName(id: string): string {
  return `Case ${id.slice(0, 8)}`;
}
export class CaseFileLimitsError extends Error {}

export function validateCaseFiles(files: CaseFile[]): void {
  if (!files.length || files.length > 6
    || files.filter((f) => f.kind === "photo").length > caseLimits.photos
    || files.filter((f) => f.kind === "pdf").length > caseLimits.pdfs
    || files.reduce((n, f) => n + f.pages, 0) > caseLimits.pages
    || files.reduce((n, f) => n + (f.uploadedBytes ?? f.bytes), 0) > caseLimits.bytes
    || files.reduce((n, f) => n + f.bytes, 0) > caseLimits.bytes) {
    throw new CaseFileLimitsError("Use up to five photos and one PDF, ten pages combined and 25 MB total.");
  }
}
