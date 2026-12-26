import { TableClient } from "@azure/data-tables";
import { BlobServiceClient } from "@azure/storage-blob";
import { QueueClient } from "@azure/storage-queue";
import { randomUUID } from "node:crypto";
import {
  caseLimits, caseViewSchema, type CaseFile, type CasePlan, type CaseRevision,
  type CaseReviewNote, type CaseStatus, type CaseSummary, type CaseView,
  type OcrPage, type SavedCaseReport
} from "../../../../packages/shared/src/cases-contract";
import { caseStorageNames, type CaseRates } from "./case-config";
import { CaseError, requireCase } from "./case-domain";

export type CaseActor = { id: string; reviewer: boolean };
export type CaseGrant = { revisionId: string; reportIds: string[]; fileIds: string[] };
export type CaseAllowance = {
  id: string; reservedInr?: number; rates?: CaseRates;
  providerBinding: string;
  inputTokens: number; outputTokens: number; ocrPages: number; searches: number;
  searchAttempts?: number; webUsageUncertain?: boolean;
};
export type CaseJob = {
  id: string; kind: "ocr" | "plan" | "analyze";
  leaseUntil: number; leaseId?: string; intent?: string; fileIndex: number;
  operationUrl?: string; query?: string; question?: string; evidenceKey?: string; polls?: number;
  sourceWarnings?: string[];
};
export type CaseRecord = {
  id: string; ownerId: string; createdAt: number; expiresAt: number;
  status: CaseStatus; files: CaseFile[]; ocrKeys: string[];
  revisionId?: string; planKey?: string; reportIds: string[];
  groups: Record<string, CaseGrant>; review?: CaseGrant;
  noteIds: string[]; notice?: string; job?: CaseJob;
  allowance?: CaseAllowance; requestIds: string[];
  deletedAt?: number; purged?: boolean;
  pendingOcr: string[];
  cardConversationIds?: string[];
  requiresRedaction?: boolean;
  redactionSources?: { file: CaseFile; state: "started" | "ready" | "failed" }[];
  redactionFlight?: { fileId: string; leaseId: string; until: number; operationUrl?: string };
  documentChat?: { conversationId: string; includeWeb: boolean };
};
export type VersionedCase = { record: CaseRecord; etag: string };
export type CaseScope = { groupId?: string; review?: boolean };
export type CaseBackend = {
  get(id: string): Promise<VersionedCase | undefined>;
  create(record: CaseRecord): Promise<boolean>;
  replace(record: CaseRecord, etag: string): Promise<boolean>;
  list(filter?: { ownerId?: string; review?: boolean }): AsyncIterable<VersionedCase>;
  put(key: string, bytes: Uint8Array, mime: string): Promise<boolean>;
  read(key: string): Promise<Uint8Array | undefined>;
  remove(key: string): Promise<void>;
  keys(prefix: string): AsyncIterable<string>;
  enqueue(caseId: string, jobId: string): Promise<void>;
  reserve(caseId: string, jobId: string, userId: string, inr: number, daily: number, userDaily: number, now: number): Promise<void>;
  claimSlot(jobId: string, now: number): Promise<boolean>;
  releaseSlot(jobId: string): Promise<void>;
  pruneReservations(before: number): Promise<void>;
};
type MetaEntity = { partitionKey: string; rowKey: string; entityType: string; payload: string; ownerId: string; reviewShared: boolean; etag?: string };
type BudgetEntity = { partitionKey: string; rowKey: string; payload: string; etag?: string };
type Budget = { total: number; users: Record<string, number>; reservations: Record<string, number> };
function status(error: unknown): number | undefined {
  return error && typeof error === "object" && "statusCode" in error && typeof error.statusCode === "number" ? error.statusCode : undefined;
}
function escapeFilter(value: string) { return value.replace(/'/g, "''"); }

export function azureCaseBackend(connection: string): CaseBackend {
  requireCase(Boolean(connection), 503, "storage", "Configure private case storage explicitly.");
  const local = connection === "UseDevelopmentStorage=true" || ["BlobEndpoint", "QueueEndpoint", "TableEndpoint"].every((key) => {
    const value = connection.split(";").find((part) => part.startsWith(`${key}=`))?.slice(key.length + 1);
    if (!value) return false;
    try { const url = new URL(value); return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname); }
    catch { return false; }
  });
  const table = TableClient.fromConnectionString(connection, caseStorageNames.table, { allowInsecureConnection: local });
  const container = BlobServiceClient.fromConnectionString(connection).getContainerClient(caseStorageNames.container);
  const queue = new QueueClient(connection, caseStorageNames.queue);
  requireCase([table.url, container.url, queue.url].every((value) => {
    const url = new URL(value);
    return url.protocol === "https:" || local && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  }), 503, "storage", "Case storage requires HTTPS except for a loopback emulator.");
  let ready: Promise<void> | undefined;
  const open = () => ready ??= (async () => {
    try { await table.createTable(); } catch (e) { if (status(e) !== 409) throw e; }
    await container.createIfNotExists();
    requireCase(!(await container.getAccessPolicy()).blobPublicAccess, 503, "storage-public", "Case storage must not allow public access.");
    await queue.createIfNotExists();
  })().catch((error: unknown) => { ready = undefined; throw error; });
  const entity = (record: CaseRecord): MetaEntity => {
    const payload = JSON.stringify(record);
    requireCase(Buffer.byteLength(payload) <= 55_000, 413, "metadata", "The case metadata limit was reached.");
    return { partitionKey: "cases", rowKey: record.id, entityType: "case", payload, ownerId: record.ownerId, reviewShared: Boolean(record.review) };
  };
  return {
    async get(id) {
      await open();
      try {
        const row = await table.getEntity<MetaEntity>("cases", id);
        requireCase(Boolean(row.etag), 503, "storage-etag", "Case storage did not provide concurrency protection.");
        return { record: JSON.parse(row.payload) as CaseRecord, etag: row.etag! };
      } catch (e) { if (status(e) === 404) return undefined; throw e; }
    },
    async create(record) {
      await open();
      try { await table.createEntity(entity(record)); return true; }
      catch (e) { if (status(e) === 409) return false; throw e; }
    },
    async replace(record, etag) {
      await open();
      try { await table.updateEntity(entity(record), "Replace", { etag }); return true; }
      catch (e) { if (status(e) === 412 || status(e) === 404) return false; throw e; }
    },
    async *list(filter = {}) {
      await open();
      const where = ["PartitionKey eq 'cases'", "entityType eq 'case'",
        ...(filter.ownerId ? [`ownerId eq '${escapeFilter(filter.ownerId)}'`] : []),
        ...(filter.review ? ["reviewShared eq true"] : [])].join(" and ");
      for await (const row of table.listEntities<MetaEntity>({ queryOptions: { filter: where } })) {
        requireCase(Boolean(row.etag), 503, "storage-etag", "Case storage did not provide concurrency protection.");
        yield { record: JSON.parse(row.payload) as CaseRecord, etag: row.etag! };
      }
    },
    async put(key, bytes, mime) {
      await open();
      try {
        await container.getBlockBlobClient(key).uploadData(bytes, {
          conditions: { ifNoneMatch: "*" }, blobHTTPHeaders: { blobContentType: mime, blobCacheControl: "private, no-store" }
        });
        return true;
      } catch (e) { if (status(e) === 409 || status(e) === 412) return false; throw e; }
    },
    async read(key) {
      await open();
      try { return await container.getBlockBlobClient(key).downloadToBuffer(); }
      catch (e) { if (status(e) === 404) return undefined; throw e; }
    },
    async remove(key) {
      await open();
      await container.getBlockBlobClient(key).deleteIfExists({ deleteSnapshots: "include" });
    },
    async *keys(prefix) {
      await open();
      for await (const blob of container.listBlobsFlat({ prefix })) yield blob.name;
    },
    async enqueue(caseId, jobId) {
      await open();
      await queue.sendMessage(Buffer.from(JSON.stringify({ caseId, jobId })).toString("base64"));
    },
    async claimSlot(jobId, now) {
      await open();
      let existing: BudgetEntity | undefined;
      try { existing = await table.getEntity<BudgetEntity>("cases", "worker-slot"); }
      catch (e) { if (status(e) !== 404) throw e; }
      if (existing && (JSON.parse(existing.payload) as { until: number }).until > now) return false;
      const row = { partitionKey: "cases", rowKey: "worker-slot", payload: JSON.stringify({ jobId, until: now + 200_000 }) };
      try {
        if (existing) await table.updateEntity(row, "Replace", { etag: existing.etag });
        else await table.createEntity(row);
        return true;
      } catch (e) { if (status(e) === 409 || status(e) === 412) return false; throw e; }
    },
    async releaseSlot(jobId) {
      await open();
      const existing = await table.getEntity<BudgetEntity>("cases", "worker-slot");
      if ((JSON.parse(existing.payload) as { jobId: string }).jobId !== jobId) return;
      try { await table.deleteEntity("cases", "worker-slot", { etag: existing.etag }); }
      catch (e) { if (status(e) !== 404 && status(e) !== 412) throw e; }
    },
    async reserve(caseId, jobId, userId, inr, daily, userDaily, now) {
      await open();
      const rowKey = `budget-${new Date(now).toISOString().slice(0, 10)}`;
      const key = `${caseId}:${jobId}`;
      for (let attempt = 0; attempt < 8; attempt++) {
        let current: BudgetEntity | undefined;
        try { current = await table.getEntity<BudgetEntity>("cases", rowKey); }
        catch (e) { if (status(e) !== 404) throw e; }
        const budget: Budget = current ? JSON.parse(current.payload) as Budget : { total: 0, users: {}, reservations: {} };
        if (budget.reservations[key] !== undefined) return;
        requireCase(budget.total + inr <= daily && (budget.users[userId] ?? 0) + inr <= userDaily,
          429, "daily-budget", "The daily document processing allowance is used. No new provider work was started.");
        budget.total += inr;
        budget.users[userId] = (budget.users[userId] ?? 0) + inr;
        budget.reservations[key] = inr;
        const payload = JSON.stringify(budget);
        requireCase(Buffer.byteLength(payload) < 55_000, 429, "daily-budget", "The document reservation ledger is full.");
        try {
          const row = { partitionKey: "cases", rowKey, payload };
          if (current) await table.updateEntity(row, "Replace", { etag: current.etag });
          else await table.createEntity(row);
          return;
        } catch (e) { if (status(e) !== 409 && status(e) !== 412) throw e; }
      }
      throw new CaseError(409, "budget-contention", "Processing admission is busy. No provider work was started.");
    },
    async pruneReservations(before) {
      await open();
      const end = `budget-${new Date(before).toISOString().slice(0, 10)}`;
      for await (const row of table.listEntities<BudgetEntity>({ queryOptions: { filter: `PartitionKey eq 'cases' and RowKey ge 'budget-' and RowKey lt '${end}'` } })) {
        await table.deleteEntity("cases", row.rowKey, { etag: row.etag });
      }
    }
  };
}

export class CaseStore {
  constructor(
    readonly backend: CaseBackend,
    readonly isGroupMember: (userId: string, groupId: string) => Promise<boolean>,
    readonly now: () => number = Date.now,
    readonly removeReferences: (caseId: string, conversationId: string) => Promise<void> = async () => {
      throw new CaseError(503, "case-reference-cleanup", "Case-card cleanup is not configured; deletion remains pending.");
    }
  ) {}

  async load(id: string): Promise<VersionedCase> {
    const item = await this.backend.get(id);
    requireCase(item && !item.record.deletedAt && item.record.expiresAt > this.now(),
      404, "case-unavailable", "This case is unavailable, deleted or expired.");
    return item;
  }
  async owner(id: string, actor: CaseActor) {
    const item = await this.load(id);
    requireCase(item.record.ownerId === actor.id, 403, "case-owner", "Only the uploader can change this case.");
    return item;
  }
  async mutate(id: string, change: (record: CaseRecord) => void, allowDeleted = false): Promise<CaseRecord> {
    for (let attempt = 0; attempt < 6; attempt++) {
      const item = allowDeleted ? await this.backend.get(id) : await this.load(id);
      requireCase(item, 404, "case-unavailable", "This case is unavailable.");
      change(item.record);
      if (await this.backend.replace(item.record, item.etag)) return item.record;
    }
    throw new CaseError(409, "case-contention", "The case changed. Refresh before continuing.");
  }
  async create(actor: CaseActor, id: string, requiresRedaction = false, documentChat?: CaseRecord["documentChat"]): Promise<CaseRecord> {
    const now = this.now();
    const record: CaseRecord = {
      id, ownerId: actor.id, createdAt: now,
      expiresAt: now + caseLimits.retentionDays * 86400_000,
      status: "draft", files: [], ocrKeys: [], reportIds: [],
      groups: {}, noteIds: [], requestIds: [], pendingOcr: [],
      ...(requiresRedaction ? { requiresRedaction: true } : {}),
      ...(documentChat ? { documentChat } : {})
    };
    if (!await this.backend.create(record)) {
      const existing = (await this.owner(id, actor)).record;
      requireCase(JSON.stringify(existing.documentChat) === JSON.stringify(documentChat),
        409, "case-mode", "This request identifier already belongs to a different case workflow.");
      return existing;
    }
    return record;
  }
  summary(record: CaseRecord, actor: CaseActor): CaseSummary {
    return {
      id: record.id, isOwner: actor.id === record.ownerId,
      status: record.documentChat && record.status === "draft" && record.redactionFlight ? "ocr" : record.status, createdAt: record.createdAt, expiresAt: record.expiresAt,
      fileCount: record.files.length, groupIds: Object.keys(record.groups),
      reviewShared: Boolean(record.review), reportCount: record.reportIds.length,
      estimatedInr: record.allowance?.reservedInr,
      requiresRedaction: record.requiresRedaction,
      extractedTextOnly: Boolean(record.documentChat),
      ...(record.notice ? { notice: record.notice } : {})
    };
  }
  async access(id: string, actor: CaseActor, scope: CaseScope = {}): Promise<{ record: CaseRecord; grant?: CaseGrant }> {
    const { record } = await this.load(id);
    if (scope.review) {
      requireCase(actor.reviewer && record.review, 403, "review-access", "This case has not been shared for your review.");
      return { record, grant: record.review };
    }
    if (scope.groupId) {
      const grant = record.groups[scope.groupId];
      requireCase(grant && await this.isGroupMember(actor.id, scope.groupId),
        403, "group-access", "Current group membership and an uploader sharing grant are required.");
      return { record, grant };
    }
    requireCase(record.ownerId === actor.id, 403, "case-access", "This is a private case.");
    return { record };
  }
  async json<T>(key: string): Promise<T> {
    const value = await this.backend.read(key);
    requireCase(value, 503, "case-persistence", "Saved case data could not be loaded.");
    return JSON.parse(Buffer.from(value).toString("utf8")) as T;
  }
  async saveJson(id: string, key: string, value: unknown): Promise<void> {
    await this.load(id);
    const bytes = Buffer.from(JSON.stringify(value));
    if (!await this.backend.put(key, bytes, "application/json")) {
      const existing = await this.backend.read(key);
      requireCase(existing && bytes.equals(existing), 409, "immutable-record", "This case revision already exists with different content.");
    }
    const current = await this.backend.get(id);
    if (!current || current.record.deletedAt || current.record.expiresAt <= this.now()) {
      await this.backend.remove(key);
      throw new CaseError(404, "case-unavailable", "This case was deleted or expired during processing.");
    }
  }
  async auditReview(id: string, actor: CaseActor, event: "read" | "consent", revisionId: string, enabled?: boolean) {
    await this.saveJson(id, `${id}/audit/${randomUUID()}.json`, {
      event: `review-${event}-attempt`, actorId: actor.id, revisionId, at: this.now(),
      ...(enabled === undefined ? {} : { enabled })
    });
  }
  async view(id: string, actor: CaseActor, scope: CaseScope = {}): Promise<CaseView> {
    const { record, grant } = await this.access(id, actor, scope);
    const revisionId = grant?.revisionId ?? record.revisionId;
    const reportIds = grant?.reportIds ?? record.reportIds;
    const [ocr, revision, plan, reports, notes, question] = await Promise.all([
      grant && !scope.review ? Promise.resolve([]) : Promise.all(record.ocrKeys.map((key) => this.json<OcrPage[]>(key))).then((all) => all.flat().filter((page) => !grant || grant.fileIds.includes(page.fileId))),
      revisionId ? this.json<CaseRevision>(`${id}/revisions/${revisionId}.json`) : Promise.resolve(undefined),
      !grant && record.planKey ? this.json<CasePlan>(record.planKey) : Promise.resolve(undefined),
      Promise.all(reportIds.map((reportId) => this.json<SavedCaseReport>(`${id}/reports/${reportId}.json`))),
      scope.review ? Promise.all(record.noteIds.map((noteId) => this.json<CaseReviewNote>(`${id}/notes/${noteId}.json`))) : Promise.resolve([]),
      record.documentChat && !grant ? this.json<string>(`${id}/question.json`) : Promise.resolve(undefined)
    ]);
    const revisions = revision ? [revision] : [];
    if (!grant) for (const report of reports) {
      if (!revisions.some((r) => r.id === report.revisionId)) revisions.push(await this.json<CaseRevision>(`${id}/revisions/${report.revisionId}.json`));
    }
    if (scope.review) await this.auditReview(id, actor, "read", revisionId!);
    const current = await this.access(id, actor, scope);
    requireCase(JSON.stringify(current.grant) === JSON.stringify(grant), 403, "case-grant-changed", "Case sharing changed during this request. Reload the currently authorized revision.");
    return caseViewSchema.parse({
      summary: { ...this.summary(record, actor), ...(grant ? { status: "complete", reportCount: reportIds.length, notice: undefined, groupIds: scope.groupId ? [scope.groupId] : [] } : {}) },
      files: record.files.filter((f) => !grant || grant.fileIds.includes(f.id)),
      ocr, revision, revisions, plan, reports, notes: notes.filter((n) => reportIds.includes(n.reportId)),
      ...(question === undefined ? {} : { question })
    });
  }
  async list(actor: CaseActor, scope: CaseScope = {}): Promise<CaseSummary[]> {
    if (scope.review) requireCase(actor.reviewer, 403, "review-role", "A server-authorized reviewer role is required.");
    if (scope.groupId) requireCase(await this.isGroupMember(actor.id, scope.groupId), 403, "group-access", "Current group membership is required.");
    const items: CaseSummary[] = [];
    for await (const { record } of this.backend.list(scope.review ? { review: true } : scope.groupId ? {} : { ownerId: actor.id })) {
      if (record.deletedAt || record.expiresAt <= this.now() || scope.groupId && !record.groups[scope.groupId]) continue;
      const grant = scope.review ? record.review : scope.groupId ? record.groups[scope.groupId] : undefined;
      if (scope.review && !grant) continue;
      items.push({ ...this.summary(record, actor), ...(grant ? {
        status: "complete", reportCount: grant.reportIds.length, notice: undefined,
        groupIds: scope.groupId ? [scope.groupId] : [], reviewShared: Boolean(scope.review), estimatedInr: 0
      } : {}) });
    }
    return items.sort((a, b) => b.createdAt - a.createdAt);
  }
  async share(id: string, actor: CaseActor, scope: "review" | string, enabled: boolean) {
    const { record } = await this.owner(id, actor);
    requireCase(!enabled || !record.documentChat, 403, "document-private", "Automatic document chats are private and cannot be shared with a group or reviewer.");
    if (scope !== "review" && enabled) requireCase(await this.isGroupMember(actor.id, scope), 403, "group-access", "Join this group before sharing your own case.");
    requireCase(!enabled || record.revisionId && record.reportIds.length > 0, 409, "share-report", "Complete and review a report before sharing.");
    const reports = enabled ? await Promise.all(record.reportIds.map((reportId) => this.json<SavedCaseReport>(`${id}/reports/${reportId}.json`))) : [];
    const reportIds = reports.filter((report) => report.revisionId === record.revisionId).map((report) => report.id);
    requireCase(!enabled || reportIds.length > 0, 409, "share-revision", "Complete a report for the current confirmed revision before sharing.");
    if (scope === "review") await this.auditReview(id, actor, "consent", record.revisionId ?? "", enabled);
    return this.mutate(id, (current) => {
      requireCase(!enabled || current.revisionId === record.revisionId, 409, "share-changed", "The case revision changed. Review it before sharing.");
      const grant: CaseGrant = { revisionId: current.revisionId ?? "", reportIds, fileIds: current.files.map((f) => f.id) };
      if (scope === "review") {
        if (enabled) current.review = grant;
        else delete current.review;
      } else {
        requireCase(!enabled || current.groups[scope] || Object.keys(current.groups).length < caseLimits.groups, 409, "group-limit", "This case has reached its sharing limit.");
        if (enabled) current.groups[scope] = grant;
        else delete current.groups[scope];
      }
    });
  }
  async note(id: string, actor: CaseActor, input: Omit<CaseReviewNote, "id" | "createdAt">) {
    const { record, grant } = await this.access(id, actor, { review: true });
    requireCase(grant?.reportIds.includes(input.reportId), 403, "review-report", "This report was not shared for review.");
    requireCase(record.noteIds.length < 100, 409, "review-limit", "The review-note limit was reached.");
    const note: CaseReviewNote = { ...input, id: randomUUID(), createdAt: this.now() };
    const key = `${id}/notes/${note.id}.json`;
    await this.saveJson(id, key, note);
    try {
      await this.mutate(id, (current) => {
        requireCase(current.review?.reportIds.includes(input.reportId), 403, "review-revoked", "Review consent was withdrawn.");
        requireCase(current.noteIds.length < 100, 409, "review-limit", "The review-note limit was reached.");
        current.noteIds.push(note.id);
      });
    } catch (error) { await this.backend.remove(key); throw error; }
    return note;
  }
  async remove(id: string, actor: CaseActor) {
    await this.owner(id, actor);
    await this.mutate(id, (record) => {
      record.deletedAt = this.now(); record.status = "deleting";
      record.groups = {}; delete record.review; delete record.job;
    });
    await this.purge(id);
  }
  async purge(id: string) {
    const item = await this.backend.get(id);
    requireCase(item && (item.record.deletedAt || item.record.expiresAt <= this.now()), 409, "purge-active", "An active case cannot be purged.");
    const record = item.record.deletedAt ? item.record
      : await this.mutate(id, (r) => { r.deletedAt = this.now(); r.status = "deleting"; r.groups = {}; delete r.review; delete r.job; }, true);
    for await (const key of this.backend.keys(`${id}/`)) await this.backend.remove(key);
    for (const conversationId of record.cardConversationIds ?? []) await this.removeReferences(id, conversationId);
    await this.mutate(id, (r) => {
      r.files = []; r.ocrKeys = []; r.reportIds = []; r.noteIds = [];
      r.ownerId = ""; r.requestIds = []; delete r.notice;
      delete r.cardConversationIds;
      delete r.documentChat;
      delete r.redactionSources; delete r.redactionFlight;
      delete r.revisionId; delete r.planKey; delete r.allowance; r.purged = true;
    }, true);
  }
}
