import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  caseLimits, caseModelOutputLimits, documentChatLimits, casePlanSchema, caseReportSchema, documentAnswerSchema, validateCaseFiles,
  type CaseFile, type CasePlan, type CaseRevision, type OcrPage,
  type CaseEvidence, type SavedCaseReport
} from "../../../src/lib/cases-contract";
import { casePromptVersion } from "../skills/case-analysis";
import { CaseStore, type CaseActor, type CaseRecord, type CaseJob, type CaseAllowance } from "./case-store";
import { CaseError, assertDeidentified, confirmCaseRevision, extractedCaseRevision, estimateCaseCost, requireCase, validateCasePlan, validateResearchQuery } from "./case-domain";
import { getCaseProviders, getCaseOcrCredentials, type CaseProviders, type CaseOcrCredentials } from "./case-config";
import { validateCaseUpload } from "./case-files";
import { submitCaseOcr, pollCaseOcr, deleteCaseOcr } from "./case-ocr";
import { runCaseModel, caseModelPayload, CaseModelFailure } from "./case-model";
import { researchCaseBooks, researchCaseWeb, caseWebPayload, CaseWebFailure, assertCaseResearchBudget } from "./case-research";

export type CaseServices = {
  providers: typeof getCaseProviders;
  ocrCredentials: typeof getCaseOcrCredentials;
  validateFile: typeof validateCaseUpload;
  submitOcr: typeof submitCaseOcr; pollOcr: typeof pollCaseOcr; deleteOcr: typeof deleteCaseOcr;
  model: typeof runCaseModel; books: typeof researchCaseBooks; web: typeof researchCaseWeb;
  enabled: () => boolean;
};
const defaults: CaseServices = {
  providers: getCaseProviders, ocrCredentials: getCaseOcrCredentials, validateFile: validateCaseUpload,
  submitOcr: submitCaseOcr, pollOcr: pollCaseOcr, deleteOcr: deleteCaseOcr,
  model: runCaseModel, books: researchCaseBooks, web: researchCaseWeb,
  enabled: () => process.env.ENABLE_CASE_ANALYSIS === "true"
};
function providerBinding(config: CaseProviders) {
  return createHash("sha256").update(JSON.stringify([
    config.CASE_OCR_ENDPOINT, config.AZURE_OPENAI_ENDPOINT, config.CASE_REASONING_DEPLOYMENT,
    config.AZURE_SEARCH_ENDPOINT, config.AZURE_SEARCH_INDEX, config.AZURE_SEARCH_API_VERSION, casePromptVersion
  ])).digest("hex");
}
function modelTokenBudget(record: CaseRecord) {
  return {
    inputRemaining: caseLimits.inputTokens - (record.documentChat ? 0 : record.allowance!.inputTokens),
    outputRemaining: caseLimits.outputTokens - (record.documentChat ? 0 : record.allowance!.outputTokens)
  };
}
export class CaseService {
  constructor(readonly store: CaseStore, readonly services: CaseServices = defaults) {}

  async createDocumentChat(actor: CaseActor, input: { requestId: string; conversationId: string; question: string; includeWeb: boolean }) {
    requireCase(this.services.enabled(), 503, "case-paused", "New case processing is paused.");
    const record = await this.store.create(actor, input.requestId, false, { conversationId: input.conversationId, includeWeb: input.includeWeb });
    await this.store.saveJson(record.id, `${record.id}/question.json`, input.question);
    return record;
  }
  async extractDocumentChat(id: string, actor: CaseActor, fileId: string, bytes: Uint8Array) {
    const { record } = await this.store.owner(id, actor);
    requireCase(record.documentChat && record.files.length === 0, 409, "document-state", "This document chat already has a source or is not an automatic document chat.");
    try {
      const preview = await this.originalOcr(id, actor, fileId, bytes, true);
      requireCase(preview.pages.length === preview.file.pages && Array.from({ length: preview.file.pages }, (_, index) => index + 1)
        .every((page) => preview.pages.some((result) => result.fileId === fileId && result.page === page)),
      502, "partial-ocr", "OCR did not return every document page. No partial clinical answer was generated.");
      const revision = extractedCaseRevision(preview.pages, this.store.now());
      const key = `${id}/ocr/${fileId}.json`;
      await this.store.saveJson(id, key, preview.pages);
      await this.store.saveJson(id, `${id}/revisions/${revision.id}.json`, revision);
      const question = await this.store.json<string>(`${id}/question.json`);
      return await this.queueJob(id, fileId, "plan", (current) => {
        requireCase(current.documentChat && current.status === "draft" && !current.files.length, 409, "document-state", "Document processing has already started.");
        current.files = [preview.file]; current.ocrKeys = [key];
        current.revisionId = revision.id; current.status = "planning";
      }, { question });
    } catch (error) {
      const current = await this.store.backend.get(id);
      if (!(error instanceof CaseError && error.status === 409) && current && !current.record.deletedAt && current.record.expiresAt > this.store.now()
        && current.record.status === "draft" && !current.record.redactionFlight) {
        await this.store.mutate(id, (value) => {
          if (value.status !== "draft" || value.redactionFlight) return;
          value.status = "failed";
          value.notice = error instanceof CaseError ? error.message : "Document extraction failed or its provider outcome is uncertain. No original was retained and no automatic paid retry was made.";
        });
      }
      throw error;
    }
  }
  async upload(id: string, actor: CaseActor, fileId: string, bytes: Uint8Array, redactionConfirmed = false) {
    const { record } = await this.store.owner(id, actor);
    requireCase(!record.documentChat, 409, "document-no-file-storage", "Automatic document chats retain extracted text only. Use document extraction, not file storage.");
    requireCase(record.status === "draft", 409, "case-state", "Only an unprocessed draft can receive source files.");
    requireCase(bytes.length > 0 && bytes.length <= caseLimits.bytes, 413, "file-size", "The file exceeds the upload limit.");
    const inputSha256 = createHash("sha256").update(bytes).digest("hex");
    const prior = record.files.find((f) => f.id === fileId);
    if (prior) {
      requireCase(prior.inputSha256 === inputSha256, 409, "file-conflict", "This upload identifier already has different content.");
      return record;
    }
    const normalized = await this.services.validateFile(bytes);
    const file: CaseFile = { id: fileId, ...normalized, bytes: normalized.bytes.length, uploadedBytes: bytes.length, inputSha256 };
    if (record.requiresRedaction) {
      const source = record.redactionSources?.find((item) => item.file.id === fileId && item.state === "ready");
      requireCase(redactionConfirmed && source && file.pages === source.file.pages && file.kind === source.file.kind,
        422, "redaction-required", "Review every source page and approve its flattened redacted copy before saving. Keep every page.");
    }
    validateCaseFiles([...record.files, file]);
    const key = `${id}/files/${fileId}`;
    if (!await this.store.backend.put(key, normalized.bytes, normalized.mime)) {
      const existing = await this.store.backend.read(key);
      requireCase(existing && Buffer.from(existing).equals(normalized.bytes), 409, "file-conflict", "This upload identifier already has different content.");
    }
    try {
      return await this.store.mutate(id, (current) => {
        requireCase(current.status === "draft", 409, "case-state", "OCR has already started for this case.");
        const existing = current.files.find((f) => f.id === fileId);
        if (existing) {
          requireCase(existing.inputSha256 === inputSha256, 409, "file-conflict", "This upload identifier already has different content.");
          return;
        }
        validateCaseFiles([...current.files, file]);
        current.files.push(file);
      });
    } catch (error) {
      const current = await this.store.backend.get(id);
      if (!current || current.record.deletedAt || !current.record.files.some((f) => f.id === fileId)) await this.store.backend.remove(key);
      throw error;
    }
  }
  async reserve(record: CaseRecord, requestId: string, pages: number): Promise<CaseAllowance> {
    const config = this.services.providers();
    const reservedInr = config.CASE_ENFORCE_BUDGETS === "true" && config.rates ? estimateCaseCost(config.rates, pages) : undefined;
    if (config.CASE_ENFORCE_BUDGETS === "true") {
      requireCase(reservedInr !== undefined && reservedInr <= caseLimits.allowanceInr, 422, "allowance", "This case exceeds the INR 5 estimated processing allowance. A smaller scope or separately approved allowance is needed.");
      await this.reserveMoney(record, requestId, reservedInr, config);
    }
    return { id: requestId, reservedInr, rates: config.rates, providerBinding: providerBinding(config), inputTokens: 0, outputTokens: 0, ocrPages: 0, searches: 0 };
  }
  private async reserveDraft(record: CaseRecord, requestId: string, pages: number): Promise<CaseAllowance> {
    const config = this.services.providers(), prior = record.allowance;
    requireCase(!prior || prior.providerBinding === providerBinding(config)
      && (config.CASE_ENFORCE_BUDGETS !== "true" || JSON.stringify(prior.rates) === JSON.stringify(config.rates)),
      409, "provider-change", "The approved provider or rates changed. Reconcile this case before continuing.");
    const searches = record.documentChat ? record.documentChat.includeWeb ? documentChatLimits.searches : 0 : caseLimits.searches;
    let reservedInr = prior?.reservedInr;
    if (config.CASE_ENFORCE_BUDGETS === "true") {
      requireCase(config.rates, 503, "budget-config", "Monetary budget enforcement requires approved rates.");
      const inputTokens = caseLimits.inputTokens * (record.documentChat ? record.documentChat.includeWeb ? 3 : 2 : 1);
      const outputTokens = record.documentChat ? caseModelOutputLimits.plan + caseModelOutputLimits.report
        + (record.documentChat.includeWeb ? caseModelOutputLimits.web : 0) : caseLimits.outputTokens;
      reservedInr = Math.max(prior?.reservedInr ?? 0, estimateCaseCost(config.rates, pages, inputTokens, outputTokens, searches));
      const limit = record.documentChat ? documentChatLimits.allowanceInr : caseLimits.allowanceInr;
      requireCase(reservedInr <= limit, 422, "allowance",
        record.documentChat ? `The complete processing request must fit the INR ${limit} estimated allowance. Select a smaller scope or obtain a revised allowance.`
          : "Both original-redaction OCR and saved-copy OCR must fit the INR 5 estimated allowance. Select a smaller scope or obtain a revised allowance.");
      const additional = reservedInr - (prior?.reservedInr ?? 0);
      if (additional > 0) await this.reserveMoney(record, requestId, additional, config);
    }
    return prior ? { ...prior, reservedInr } : {
      id: requestId, reservedInr, rates: config.rates, providerBinding: providerBinding(config),
      inputTokens: 0, outputTokens: 0, ocrPages: 0, searches: 0
    };
  }
  private async reserveMoney(record: CaseRecord, requestId: string, inr: number, config: CaseProviders) {
    requireCase(config.CASE_DAILY_ALLOWANCE_INR !== undefined && config.CASE_USER_DAILY_ALLOWANCE_INR !== undefined,
      503, "budget-config", "Monetary budget enforcement requires explicit daily limits.");
    await this.store.backend.reserve(record.id, requestId, record.ownerId, inr,
      config.CASE_DAILY_ALLOWANCE_INR, config.CASE_USER_DAILY_ALLOWANCE_INR, this.store.now());
  }
  async previewForRedaction(id: string, actor: CaseActor, fileId: string, bytes: Uint8Array) {
    return this.originalOcr(id, actor, fileId, bytes, false);
  }
  private async originalOcr(id: string, actor: CaseActor, fileId: string, bytes: Uint8Array, extractedOnly: boolean) {
    const { record } = await this.store.owner(id, actor);
    requireCase(this.services.enabled(), 503, "case-paused", "New case processing is paused.");
    requireCase((extractedOnly ? record.documentChat : record.requiresRedaction) && record.status === "draft" && !record.job,
      409, "case-state", "Original OCR is available only before saving a reviewed redacted source.");
    requireCase(!record.redactionSources?.some((item) => item.file.id === fileId),
      409, "redaction-attempt-used", "This original OCR attempt has already started. Do not retry an uncertain paid request.");
    requireCase(bytes.length > 0 && bytes.length <= caseLimits.bytes, 413, "file-size", "The source exceeds 25 MB.");
    const normalized = await this.services.validateFile(bytes);
    const file: CaseFile = {
      id: fileId, kind: normalized.kind, mime: normalized.mime, sha256: normalized.sha256,
      bytes: normalized.bytes.length, uploadedBytes: bytes.length, pages: normalized.pages,
      inputSha256: createHash("sha256").update(bytes).digest("hex")
    };
    const originals = [...(record.redactionSources ?? []).map((item) => item.file), file];
    requireCase(!extractedOnly || originals.length === 1, 409, "document-attempt-used", "One document extraction attempt is allowed per question. Reconcile this attempt before authorizing another.");
    validateCaseFiles(originals);
    const leaseId = randomUUID();
    requireCase(await this.store.backend.claimSlot(leaseId, this.store.now()), 409, "case-busy", "Case processing is busy. No OCR submission was made.");
    let operation: string | undefined, preview: { file: CaseFile; pages: OcrPage[] } | undefined;
    try {
      const allowance = await this.reserveDraft(record, fileId, originals.reduce((n, item) => n + item.pages * (extractedOnly ? 1 : 2), 0));
      await this.store.mutate(id, (current) => {
        requireCase(current.status === "draft" && !current.job
          && (!current.redactionFlight || current.redactionFlight.until <= this.store.now())
          && !current.redactionSources?.some((item) => item.file.id === fileId)
          && JSON.stringify(current.allowance) === JSON.stringify(record.allowance),
        409, "case-busy", "The case changed or original OCR is already running. No new OCR submission was made.");
        validateCaseFiles([...(current.redactionSources ?? []).map((item) => item.file), file]);
        current.redactionSources ??= [];
        current.redactionSources.push({ file, state: "started" });
        current.redactionFlight = { fileId, leaseId, until: this.store.now() + 200_000 };
        current.allowance = allowance;
      });
      const config = this.services.providers(), signal = AbortSignal.timeout(180_000);
      requireCase(allowance.providerBinding === providerBinding(config)
        && (config.CASE_ENFORCE_BUDGETS !== "true" || JSON.stringify(allowance.rates) === JSON.stringify(config.rates)),
        409, "provider-change", "The approved provider or rates changed. No original OCR submission was made.");
      requireCase(this.services.enabled(), 503, "case-paused", "New case processing is paused.");
      await this.store.owner(id, actor);
      operation = await this.services.submitOcr(normalized.bytes, file, config, signal);
      const receivedOperation = operation;
      await this.store.mutate(id, (current) => {
        if (!current.pendingOcr.includes(receivedOperation)) current.pendingOcr.push(receivedOperation);
        if (current.redactionFlight?.leaseId === leaseId) current.redactionFlight.operationUrl = receivedOperation;
        if (current.allowance) current.allowance.ocrPages += file.pages;
      }, true);
      for (let poll = 0; poll < 40; poll++) {
        requireCase(this.services.enabled(), 503, "case-paused", "New case processing is paused.");
        const active = await this.store.owner(id, actor);
        requireCase(active.record.status === "draft" && active.record.redactionFlight?.leaseId === leaseId,
          409, "ocr-stopped", "Document OCR was stopped. No further processing was started.");
        const pages = await this.services.pollOcr(operation, file, config, signal);
        if (pages) {
          await this.store.mutate(id, (current) => {
            requireCase(current.status === "draft" && current.redactionFlight?.leaseId === leaseId, 409, "redaction-stopped", "Original OCR was stopped.");
            current.redactionSources!.find((item) => item.file.id === fileId)!.state = "ready";
          });
          // Original bytes stay transient. The automatic path persists only the extracted text.
          preview = { file, pages };
          break;
        }
        await delay(2000, undefined, { signal });
      }
      requireCase(preview, 502, "ocr-poll-limit", "Original OCR exceeded its polling allowance. Its submission will not be automatically repeated.");
    } finally {
      try {
        if (operation) {
          try { await this.cleanupOcr(id, operation, this.services.ocrCredentials(), AbortSignal.timeout(15_000)); }
          catch { console.warn("Original OCR cleanup configuration unavailable", { caseId: id }); }
        }
        await this.store.mutate(id, (current) => {
          if (current.redactionFlight?.leaseId !== leaseId) return;
          const source = current.redactionSources?.find((item) => item.file.id === fileId);
          if (source?.state === "started") source.state = "failed";
          delete current.redactionFlight;
        }, true);
      } finally { await this.store.backend.releaseSlot(leaseId); }
    }
    await this.store.owner(id, actor);
    requireCase(this.services.enabled(), 503, "case-paused", "New case processing is paused.");
    return preview;
  }
  async startOcr(id: string, actor: CaseActor, requestId: string) {
    const { record } = await this.store.owner(id, actor);
    requireCase(!record.documentChat, 409, "document-state", "Automatic document extraction does not use saved source files.");
    if (record.requestIds.includes(requestId)) return record;
    requireCase(record.status === "draft", 409, "case-state", "OCR can start only once for a draft. Failed unknown submissions must be reconciled, not automatically repeated.");
    validateCaseFiles(record.files);
    requireCase(!record.redactionFlight, 409, "redaction-busy", "Finish original OCR and redaction before analyzing saved copies.");
    const pages = record.files.reduce((n, f) => n + f.pages, 0);
    const allowance = record.requiresRedaction
      ? await this.reserveDraft(record, requestId, (record.allowance?.ocrPages ?? 0) + pages)
      : await this.reserve(record, requestId, pages);
    return this.queueJob(id, requestId, "ocr", (current) => {
      requireCase(current.status === "draft", 409, "case-state", "This case has already started OCR.");
      current.allowance = allowance; current.status = "ocr";
    });
  }
  async confirm(id: string, actor: CaseActor, input: { pages: { id: string; text: string }[]; requestId: string }) {
    const { record } = await this.store.owner(id, actor);
    requireCase(!record.documentChat, 409, "document-state", "Automatic document chats do not use the manual confirmation workflow.");
    requireCase(record.reportIds.length < 20, 409, "report-limit", "This case has reached its revision limit.");
    if (record.requestIds.includes(input.requestId)) return record;
    requireCase(["review", "complete", "failed", "incomplete", "query-review"].includes(record.status) && !record.job,
      409, "case-state", "Wait for OCR or the current analysis before confirming a revision.");
    const pages = (await Promise.all(record.ocrKeys.map((key) => this.store.json<OcrPage[]>(key)))).flat();
    requireCase(pages.length === record.files.reduce((n, file) => n + file.pages, 0)
      && record.files.every((file) => Array.from({ length: file.pages }, (_, i) => i + 1)
        .every((page) => pages.some((p) => p.fileId === file.id && p.page === page))),
    409, "partial-ocr", "OCR has not completed for every source page. Partial OCR cannot be confirmed for analysis.");
    const revision = confirmCaseRevision(pages, input.pages, this.store.now());
    const allowance = record.revisionId || !record.allowance
      ? await this.reserve(record, input.requestId, 0) : record.allowance;
    await this.store.saveJson(id, `${id}/revisions/${revision.id}.json`, revision);
    return this.queueJob(id, input.requestId, "plan", (current) => {
      current.allowance = allowance; current.revisionId = revision.id;
      delete current.planKey; current.status = "planning";
    });
  }
  async analyze(id: string, actor: CaseActor, input: { requestId: string; query: string; question: string }) {
    const { record } = await this.store.owner(id, actor);
    requireCase(!record.documentChat, 409, "document-state", "Automatic document chats run their own bounded research without a manual restart.");
    if (record.requestIds.includes(input.requestId)) return record;
    requireCase(record.planKey && record.revisionId && !record.job
      && ["query-review", "complete", "incomplete", "failed"].includes(record.status),
    409, "case-state", "Confirm OCR and review the proposed research query before analysis.");
    requireCase(record.reportIds.length < 20, 409, "report-limit", "This case has reached its report limit.");
    const query = validateResearchQuery(input.query);
    assertDeidentified(input.question);
    const allowance = record.status === "query-review" && record.allowance
      ? record.allowance : await this.reserve(record, input.requestId, 0);
    return this.queueJob(id, input.requestId, "analyze", (current) => {
      current.allowance = allowance; current.status = "research";
    }, { query, question: input.question });
  }
  private async queueJob(id: string, requestId: string, kind: CaseJob["kind"], change: (record: CaseRecord) => void, extra: Partial<CaseJob> = {}) {
    requireCase(this.services.enabled(), 503, "case-paused", "New case processing is paused.");
    const record = await this.store.mutate(id, (current) => {
      if (current.requestIds.includes(requestId)) return;
      requireCase(!current.job && current.requestIds.length < 60, 409, "case-busy", "This case already has work in progress or reached its attempt limit.");
      change(current);
      current.requestIds.push(requestId); delete current.notice;
      current.job = { id: requestId, kind, fileIndex: 0, leaseUntil: 0, ...extra };
    });
    // The persistent job is an outbox; maintenance also dispatches it after enqueue failure.
    await this.store.backend.enqueue(id, requestId);
    return record;
  }
  async cancel(id: string, actor: CaseActor) {
    await this.store.owner(id, actor);
    return this.store.mutate(id, (r) => {
      r.status = "cancelled"; delete r.job;
      r.notice = "Processing was stopped. Already submitted provider work may still be billed; it will not be retried automatically.";
    });
  }
  private async active(id: string, job: CaseJob) {
    const { record } = await this.store.load(id);
    requireCase(this.services.enabled() && record.job?.id === job.id && job.leaseId && record.job.leaseId === job.leaseId
      && record.job.leaseUntil > this.store.now(), 409, "job-stopped", "This processing job is no longer active.");
    return record;
  }
  private async intent(id: string, job: CaseJob, value: string) {
    await this.active(id, job);
    await this.store.mutate(id, (r) => {
      requireCase(r.job?.id === job.id && r.job.leaseId === job.leaseId && r.job.leaseUntil > this.store.now() && !r.job.intent,
        409, "attempt-used", "This provider attempt has already started or its lease expired.");
      r.job.intent = value;
      if (value === "research") {
        assertCaseResearchBudget(r.allowance!.searchAttempts ?? r.allowance!.searches);
        r.allowance!.searchAttempts = (r.allowance!.searchAttempts ?? 0) + 1;
      }
    });
  }
  async work(id: string, jobId: string): Promise<void> {
    const initial = await this.store.backend.get(id);
    if (!initial || initial.record.deletedAt || initial.record.expiresAt <= this.store.now()
      || initial.record.job?.id !== jobId || initial.record.job.leaseUntil > this.store.now()) return;
    if (!this.services.enabled()) return;
    if (initial.record.job.intent) {
      await this.store.mutate(id, (r) => {
        if (r.job?.id !== jobId || r.job.leaseUntil > this.store.now()) return;
        r.status = "failed";
        r.notice = "A prior external-call outcome is unknown. Reconcile it before authorizing another attempt; no automatic paid retry was made.";
        delete r.job;
      });
      return;
    }
    const leaseId = randomUUID();
    if (!await this.store.backend.claimSlot(leaseId, this.store.now())) return;
    try {
      let claimed = false;
      const record = await this.store.mutate(id, (r) => {
        claimed = false;
        if (r.job?.id !== jobId || r.job.leaseUntil > this.store.now()) return;
        requireCase(!r.job.intent, 409, "reconciliation", "A prior external-call outcome is unknown. Reconcile it before authorizing another attempt.");
        r.job.leaseUntil = this.store.now() + 200_000; r.job.leaseId = leaseId; claimed = true;
      });
      if (!claimed || !record.job) return;
      const signal = AbortSignal.timeout(180_000);
      const config = this.services.providers();
      requireCase(record.allowance && (config.CASE_ENFORCE_BUDGETS !== "true" || JSON.stringify(record.allowance.rates) === JSON.stringify(config.rates)),
        409, "rate-change", "The approved rate snapshot changed. Reconcile the remaining allowance before continuing.");
      requireCase(record.allowance.providerBinding === providerBinding(config), 409, "provider-change", "The approved provider or model configuration changed. Reconcile the remaining allowance before continuing.");
      if (record.job.kind === "ocr") await this.ocrStep(record, config, signal);
      else if (record.job.kind === "plan") await this.planStep(record, config, signal);
      else await this.analysisStep(record, config, signal);
    } catch (error) {
      const safe = error instanceof CaseError ? error.message
        : "Case processing failed or its provider outcome is uncertain. Any partial report is incomplete. No automatic paid retry was made.";
      const current = await this.store.backend.get(id);
      if (current && !current.record.deletedAt && current.record.expiresAt > this.store.now()) {
        await this.store.mutate(id, (r) => {
          if (r.job?.id !== jobId || r.job.leaseId !== leaseId) return;
          r.status = r.job.kind === "analyze" ? "incomplete" : "failed";
          if (error instanceof CaseModelFailure && r.allowance) {
            r.allowance.inputTokens += error.usage.inputTokens;
            r.allowance.outputTokens += error.usage.outputTokens;
          }
          if (error instanceof CaseWebFailure && r.allowance) {
            r.allowance.inputTokens += error.usage.inputTokens ?? 0;
            r.allowance.outputTokens += error.usage.outputTokens ?? 0;
            r.allowance.searches += error.usage.searches ?? 0;
            r.allowance.webUsageUncertain = error.usage.inputTokens === undefined
              || error.usage.outputTokens === undefined || error.usage.searches === undefined;
          }
          r.notice = safe; delete r.job;
        });
      }
      console.warn("Case job stopped", { code: error instanceof CaseError ? error.code : "provider-or-validation",
        ...(error instanceof CaseModelFailure ? { reason: error.reason } : {}), jobId });
    } finally { await this.store.backend.releaseSlot(leaseId); }
    if (!initial.record.documentChat) return;
    const continuation = await this.store.backend.get(id);
    if (continuation?.record.documentChat && !continuation.record.deletedAt && continuation.record.expiresAt > this.store.now()
      && continuation.record.job && !continuation.record.job.intent && continuation.record.job.leaseUntil <= this.store.now()
      && this.services.enabled()) {
      await this.store.backend.enqueue(id, continuation.record.job.id);
    }
  }
  private async ocrStep(record: CaseRecord, config: CaseProviders, signal: AbortSignal) {
    const job = record.job!;
    const file = record.files[job.fileIndex];
    requireCase(file, 409, "ocr-state", "The OCR job has no source file.");
    let operation = job.operationUrl;
    if (!operation) {
      await this.intent(record.id, job, "ocr-submit");
      const bytes = await this.store.backend.read(`${record.id}/files/${file.id}`);
      requireCase(bytes, 503, "file-unavailable", "The private source file could not be loaded.");
      operation = await this.services.submitOcr(bytes, file, config, signal);
      const receivedOperation = operation;
      await this.store.mutate(record.id, (r) => {
        if (!r.pendingOcr.includes(receivedOperation)) r.pendingOcr.push(receivedOperation);
        if (r.deletedAt || r.job?.id !== job.id || r.job.leaseId !== job.leaseId) return;
        r.job.operationUrl = receivedOperation; delete r.job.intent;
        r.allowance!.ocrPages += file.pages;
      }, true);
    }
    await this.active(record.id, job);
    const pages = await this.services.pollOcr(operation, file, config, signal);
    if (!pages) {
      await this.store.mutate(record.id, (r) => {
        requireCase(r.job?.id === job.id && r.job.leaseId === job.leaseId, 409, "job-stopped", "OCR was stopped.");
        r.job.polls = (r.job.polls ?? 0) + 1;
        requireCase(r.job.polls <= 40, 502, "ocr-poll-limit", "OCR has not completed within its polling allowance. Reconcile the saved operation; do not resubmit it.");
        r.job.leaseUntil = 0;
      });
      return;
    }
    if (record.requiresRedaction) pages.forEach((page) => assertDeidentified(page.text));
    const key = `${record.id}/ocr/${file.id}.json`;
    await this.store.saveJson(record.id, key, pages);
    await this.active(record.id, job);
    await this.store.mutate(record.id, (r) => {
      requireCase(r.job?.id === job.id && r.job.leaseId === job.leaseId, 409, "job-stopped", "OCR was stopped.");
      if (!r.ocrKeys.includes(key)) r.ocrKeys.push(key);
      r.job.fileIndex++; r.job.leaseUntil = 0; delete r.job.operationUrl;
      if (r.job.fileIndex === r.files.length) { r.status = "review"; delete r.job; }
    });
    await this.cleanupOcr(record.id, operation, config, signal);
  }
  private async cleanupOcr(id: string, operation: string, config: CaseOcrCredentials, signal: AbortSignal) {
    try {
      await this.services.deleteOcr(operation, config, signal);
      await this.store.mutate(id, (r) => { r.pendingOcr = r.pendingOcr.filter((url) => url !== operation); }, true);
    } catch {
      console.warn("Case OCR cleanup pending", { caseId: id });
    }
  }
  private async planStep(record: CaseRecord, config: CaseProviders, signal: AbortSignal) {
    const job = record.job!;
    const revision = await this.store.json<CaseRevision>(`${record.id}/revisions/${record.revisionId}.json`);
    const request = { kind: "plan" as const, revision, question: job.question, ...modelTokenBudget(record) };
    caseModelPayload(request, config);
    await this.intent(record.id, job, "planning-model");
    const result = await this.services.model(request, config, signal);
    const plan = validateCasePlan(casePlanSchema.parse(result.value), revision);
    const key = `${record.id}/plans/${job.id}.json`;
    await this.store.saveJson(record.id, key, plan);
    await this.active(record.id, job);
    await this.store.mutate(record.id, (r) => {
      requireCase(r.job?.id === job.id && r.job.leaseId === job.leaseId, 409, "job-stopped", "Planning was stopped.");
      r.allowance!.inputTokens += result.usage.inputTokens;
      r.allowance!.outputTokens += result.usage.outputTokens;
      r.planKey = key;
      if (r.documentChat) {
        r.status = "research";
        r.job = { id: randomUUID(), kind: "analyze", fileIndex: 0, leaseUntil: 0, query: plan.webQuery, question: job.question };
      } else { r.status = "query-review"; delete r.job; }
    });
  }
  private async analysisStep(record: CaseRecord, config: CaseProviders, signal: AbortSignal) {
    const job = record.job!;
    const revision = await this.store.json<CaseRevision>(`${record.id}/revisions/${record.revisionId}.json`);
    const plan = await this.store.json<CasePlan>(record.planKey!);
    if (!job.evidenceKey) {
      assertCaseResearchBudget(record.allowance!.searchAttempts ?? record.allowance!.searches);
      const budget = {
        ...modelTokenBudget(record),
        searchLimit: record.documentChat ? documentChatLimits.searches : caseLimits.searches
      };
      const webEnabled = !record.documentChat || record.documentChat.includeWeb;
      let webPreflightFailure: CaseWebFailure | undefined;
      if (webEnabled) {
        try { caseWebPayload(job.query!, config, budget); }
        catch (error) {
          if (!record.documentChat || !(error instanceof CaseError)
            || !["context-budget", "output-budget"].includes(error.code)) throw error;
          requireCase(budget.outputRemaining >= 2400, 422, "output-budget", "Not enough output allowance remains for a complete report.");
          webPreflightFailure = new CaseWebFailure(error.code, error.message, { inputTokens: 0, outputTokens: 0, searches: 0 });
        }
      }
      await this.intent(record.id, job, "research");
      const [books, web] = await Promise.allSettled([
        this.services.books(plan, config, signal),
        webPreflightFailure ? Promise.reject(webPreflightFailure) : webEnabled ? this.services.web(job.query!, config, signal, budget)
          : Promise.resolve({ evidence: [], usage: { inputTokens: 0, outputTokens: 0, searches: 0 } })
      ]);
      if (web.status === "rejected" && !record.documentChat) throw web.reason;
      if (web.status === "rejected") console.warn("Case web research failed", {
        caseId: record.id, code: web.reason instanceof CaseError ? web.reason.code : "unknown"
      });
      const receipt = web.status === "fulfilled" ? web.value.usage
        : web.reason instanceof CaseWebFailure ? web.reason.usage : {};
      const { inputTokens, outputTokens, searches } = receipt;
      if (inputTokens === undefined || outputTokens === undefined || searches === undefined) {
        throw web.status === "rejected" && web.reason instanceof CaseWebFailure ? web.reason
          : new CaseWebFailure("web-usage", "Web research failed without a complete usage receipt. The remaining paid allowance cannot be verified; no further model call was made.", receipt);
      }
      if (inputTokens > budget.inputRemaining || outputTokens > budget.outputRemaining) {
        throw new CaseWebFailure("web-token-budget", "Web research exhausted the remaining model allowance. Usage was retained; no further paid call was made.", receipt);
      }
      await this.active(record.id, job);
      await this.store.mutate(record.id, (r) => {
        requireCase(r.job?.id === job.id && r.job.leaseId === job.leaseId, 409, "job-stopped", "Research was stopped.");
        r.allowance!.inputTokens += inputTokens;
        r.allowance!.outputTokens += outputTokens;
        r.allowance!.searches += searches;
      });
      if (books.status === "rejected" && !record.documentChat) throw books.reason;
      const evidence = [
        ...(books.status === "fulfilled" ? books.value : []),
        ...(web.status === "fulfilled" ? web.value.evidence : [])
      ];
      requireCase(evidence.length > 0, 502, "research-unavailable",
        "Neither books nor web returned usable evidence. No supported answer could be generated, and no paid search was repeated.");
      const sourceWarnings = [
        ...(books.status === "rejected" ? ["Book retrieval was unavailable. This is a partial answer using the available web evidence only."] : []),
        ...(web.status === "rejected" ? [searches > budget.searchLimit
          ? "Web research exceeded its search allowance. No more web calls were made; this partial answer uses book evidence only."
          : "Web research was unavailable or invalid. No web retry was made; this partial answer uses book evidence only."] : [])
      ];
      const key = `${record.id}/evidence/${job.id}.json`;
      await this.store.saveJson(record.id, key, evidence);
      await this.active(record.id, job);
      await this.store.mutate(record.id, (r) => {
        requireCase(r.job?.id === job.id && r.job.leaseId === job.leaseId, 409, "job-stopped", "Research was stopped.");
        r.job.evidenceKey = key;
        if (sourceWarnings.length) {
          r.job.sourceWarnings = sourceWarnings;
          r.notice = sourceWarnings.join(" ");
        }
        delete r.job.intent; r.job.leaseUntil = 0;
      });
      return;
    }
    const evidence = await this.store.json<CaseEvidence[]>(job.evidenceKey);
    const sourceWarnings = [...(job.sourceWarnings ?? [])];
    const selected = new Set(plan.factRefs);
    const reportRevision = record.documentChat ? { ...revision, spans: revision.spans.filter((span) => selected.has(span.id)) } : revision;
    const request = {
      kind: record.documentChat ? "answer" as const : "report" as const, revision: reportRevision,
      plan: { ...plan, missingInformation: [...sourceWarnings, ...plan.missingInformation] },
      evidence, question: job.question,
      ...modelTokenBudget(record)
    };
    if (record.documentChat) {
      const firstBook = evidence.find((source) => source.kind === "book");
      if (firstBook) request.evidence = [firstBook, ...evidence.filter((source) => source.kind === "web"),
        ...evidence.filter((source) => source.kind === "book" && source !== firstBook)];
    }
    const outputRemaining = request.outputRemaining;
    for (;;) {
      request.outputRemaining = outputRemaining;
      try {
        const { inputBound } = caseModelPayload(request, config);
        if (record.documentChat && config.CASE_ENFORCE_BUDGETS === "true") {
          const { rates, reservedInr } = record.allowance!;
          requireCase(rates && reservedInr !== undefined,
            503, "budget-config", "Monetary budget enforcement requires an approved reservation.");
          const spentUsd = record.allowance!.inputTokens * rates.inputPerMillionUsd / 1e6
            + record.allowance!.outputTokens * rates.outputPerMillionUsd / 1e6
            + record.allowance!.ocrPages * rates.ocrPerThousandUsd / 1000
            + record.allowance!.searches * rates.webPerThousandUsd / 1000
            + caseLimits.embeddingTokens * rates.embeddingPerMillionUsd / 1e6;
          const remainingUsd = reservedInr / (rates.inrPerUsd * rates.headroom) - spentUsd;
          request.outputRemaining = Math.min(request.outputRemaining,
            Math.floor((remainingUsd - inputBound * rates.inputPerMillionUsd / 1e6) * 1e6 / rates.outputPerMillionUsd));
          caseModelPayload(request, config);
        }
        break;
      } catch (error) {
        if (!record.documentChat || !(error instanceof CaseError)
          || !["context-budget", "output-budget"].includes(error.code) || request.evidence.length <= 1) throw error;
        const warning = "Some retrieved passages were omitted to fit the remaining processing allowance. This partial answer uses only the cited evidence.";
        if (!sourceWarnings.includes(warning)) sourceWarnings.push(warning);
        request.plan.missingInformation = [...sourceWarnings, ...plan.missingInformation];
        request.evidence = request.evidence.slice(0, -1);
      }
    }
    await this.intent(record.id, job, "report-model");
    const result = await this.services.model(request, config, signal);
    sourceWarnings.push(...(result.warnings ?? []));
    const report: SavedCaseReport = {
      id: randomUUID(), revisionId: revision.id, createdAt: this.store.now(),
      question: job.question ?? "", report: record.documentChat ? documentAnswerSchema.parse(result.value) : caseReportSchema.parse(result.value), evidence: request.evidence,
      model: config.CASE_REASONING_DEPLOYMENT, promptVersion: casePromptVersion,
      inputTokens: record.allowance!.inputTokens + result.usage.inputTokens,
      outputTokens: record.allowance!.outputTokens + result.usage.outputTokens,
      searches: record.allowance!.searches,
      estimatedInr: record.allowance!.reservedInr, budgetEnforced: config.CASE_ENFORCE_BUDGETS === "true",
      complete: sourceWarnings.length === 0,
      ...(sourceWarnings.length ? { sourceWarnings } : {})
    };
    await this.store.saveJson(record.id, `${record.id}/reports/${report.id}.json`, report);
    await this.active(record.id, job);
    await this.store.mutate(record.id, (r) => {
      requireCase(r.job?.id === job.id && r.job.leaseId === job.leaseId, 409, "job-stopped", "Report generation was stopped.");
      r.allowance!.inputTokens = report.inputTokens; r.allowance!.outputTokens = report.outputTokens;
      r.reportIds.push(report.id); r.status = report.complete ? "complete" : "incomplete"; delete r.job;
      if (sourceWarnings.length) r.notice = sourceWarnings.join(" ");
      else delete r.notice;
    });
  }
  async maintenance() {
    let failures = 0;
    for await (const { record } of this.store.backend.list()) {
      try {
      if (record.redactionFlight && record.redactionFlight.until <= this.store.now()) {
        await this.store.mutate(record.id, (current) => {
          if (!current.redactionFlight || current.redactionFlight.until > this.store.now()) return;
          const source = current.redactionSources?.find((item) => item.file.id === current.redactionFlight!.fileId);
          if (source?.state === "started") source.state = "failed";
          delete current.redactionFlight;
          if (current.documentChat && current.status === "draft") current.status = "failed";
          if (!current.deletedAt) current.notice = "Original OCR preview was interrupted. No original was stored and no automatic paid retry was made.";
        }, true);
      }
      for (const operation of record.pendingOcr) {
        if (record.job?.operationUrl === operation && !record.deletedAt && record.expiresAt > this.store.now()) continue;
        if (record.redactionFlight?.operationUrl === operation && record.redactionFlight.until > this.store.now()
          && !record.deletedAt && record.expiresAt > this.store.now()) continue;
        try { await this.cleanupOcr(record.id, operation, this.services.ocrCredentials(), AbortSignal.timeout(15_000)); }
        catch { console.warn("Case OCR cleanup configuration unavailable", { caseId: record.id }); }
      }
      if ((record.deletedAt || record.expiresAt <= this.store.now()) && !record.purged) {
        await this.store.purge(record.id);
        continue;
      }
      if (record.job && record.job.leaseUntil <= this.store.now() && this.services.enabled()) {
        await this.store.backend.enqueue(record.id, record.job.id);
      }
      } catch {
        failures++;
        console.error("Case maintenance failed", { caseId: record.id });
      }
    }
    await this.store.backend.pruneReservations(this.store.now() - caseLimits.retentionDays * 86400_000);
    requireCase(failures === 0, 503, "case-maintenance", "Some case cleanup or dispatch operations failed; retained tasks require reconciliation.");
  }
}
