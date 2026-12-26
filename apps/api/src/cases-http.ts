import type { HttpRequest, HttpResponseInit } from "@azure/functions";
import { z, ZodError } from "zod";
import {
  caseAnalyzeSchema, caseConfirmSchema, caseCreateSchema, caseIdSchema,
  caseLimits, caseReviewInputSchema, caseShareSchema, documentChatCreateSchema, CaseFileLimitsError
} from "../../../packages/shared/src/cases-contract";
import { authenticateRequest, originHeaders, readBody } from "./http";
import { getCaseSettings, type CaseSettings } from "./server/case-config";
import { CaseError, requireCase } from "./server/case-domain";
import { azureCaseBackend, CaseStore, type CaseScope } from "./server/case-store";
import { CaseService } from "./server/case-service";
import { defaultChatStore } from "./server/chat-store";
import { userIdFor } from "./server/analytics";
import { verifyGoogleToken } from "./server/auth";
import { caseReferenceRemover, caseReferenceWriter, documentConversationPreparer } from "./server/case-chat";
import { defaultRealtimeService } from "./server/realtime";

let defaultService: CaseService | undefined;
export function defaultCaseService(): CaseService {
  if (defaultService) return defaultService;
  const settings = getCaseSettings();
  requireCase(settings.CASE_STORAGE_CONNECTION_STRING, 503, "case-storage", "Private case storage is not configured.");
  return defaultService = new CaseService(new CaseStore(azureCaseBackend(settings.CASE_STORAGE_CONNECTION_STRING), async (userId, groupId) => {
    const group = await defaultChatStore.assertMember(userId, groupId);
    return group?.type === "group";
  }, Date.now, caseReferenceRemover(defaultChatStore, defaultRealtimeService)));
}
type Dependencies = { settings: () => CaseSettings; service: () => CaseService; verifyAuth: typeof verifyGoogleToken; reference?: ReturnType<typeof caseReferenceWriter>; prepareDocumentConversation?: ReturnType<typeof documentConversationPreparer> };
export function createCaseHandler(deps: Dependencies = { settings: getCaseSettings, service: defaultCaseService, verifyAuth: verifyGoogleToken, reference: caseReferenceWriter(defaultChatStore, defaultRealtimeService), prepareDocumentConversation: documentConversationPreparer(defaultChatStore) }) {
  return async (request: HttpRequest): Promise<HttpResponseInit> => {
    const cors = originHeaders(request);
    if ("response" in cors) return cors.response;
    const headers = { ...cors.headers, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
    const methods = ["GET", "POST", "PUT", "DELETE"];
    if (request.method === "OPTIONS") {
      const requested = request.headers.get("access-control-request-headers")?.split(",").map((s) => s.trim().toLowerCase()) ?? [];
      if (!methods.includes(request.headers.get("access-control-request-method") ?? "GET")
        || requested.some((s) => !["authorization", "content-type"].includes(s))) return { status: 403, headers };
      return { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": `${methods.join(", ")}, OPTIONS`, "Access-Control-Allow-Headers": "Authorization, Content-Type" } };
    }
    if (!methods.includes(request.method)) return { status: 405, headers };
    try {
      const settings = deps.settings();
      const auth = await authenticateRequest(request, settings.GOOGLE_CLIENT_ID, headers, deps.verifyAuth);
      if ("response" in auth) return auth.response;
      const actor = {
        id: userIdFor(auth.user.sub),
        reviewer: settings.ENABLE_CASE_REVIEW === "true" && settings.CASE_REVIEWER_SUBJECTS.includes(auth.user.sub)
      };
      const processing = settings.ENABLE_CASE_ANALYSIS === "true";
      const action = request.params.action ?? "";
      const rawId = request.params.id;
      const url = new URL(request.url);
      const groupId = url.searchParams.get("groupId") ?? undefined;
      const review = url.searchParams.get("review") === "true";
      requireCase(!(groupId && review), 400, "scope", "Choose either group access or developer review.");
      if (groupId) requireCase(caseIdSchema.safeParse(groupId).success, 400, "group-id", "Invalid group identifier.");
      const scope: CaseScope = { groupId, review };
      if (rawId === "capabilities" && !action && request.method === "GET") {
        return { headers, jsonBody: { enabled: processing, reviewer: actor.reviewer, retentionDays: caseLimits.retentionDays } };
      }
      const service = deps.service();
      if (!rawId && request.method === "GET") return { headers, jsonBody: { cases: await service.store.list(actor, scope) } };
      const json = async () => {
        requireCase(request.headers.get("content-type")?.includes("application/json"), 415, "json-required", "Send a JSON request.");
        try { return await readBody(request, 180_000); }
        catch { throw new CaseError(400, "request-body", "The request body is invalid or too large."); }
      };
      if (rawId === "chat" && !action && request.method === "POST") {
        requireCase(processing, 503, "case-paused", "Document processing is paused.");
        requireCase(!groupId && !review, 403, "document-scope", "Document uploads are available only in your own direct conversations.");
        const input = documentChatCreateSchema.parse(await json());
        requireCase(deps.prepareDocumentConversation && deps.reference, 503, "document-chat-storage", "Private document conversation storage is not configured.");
        await deps.prepareDocumentConversation(actor, input.conversationId);
        const record = await service.createDocumentChat(actor, input);
        await deps.reference(service.store, record.id, actor, input.conversationId, input.requestId);
        return { status: 201, headers, jsonBody: { case: await service.store.view(record.id, actor) } };
      }
      if (!rawId && request.method === "POST") {
        requireCase(processing, 503, "case-paused", "Document processing is paused.");
        const input = caseCreateSchema.parse(await json());
        const record = await service.store.create(actor, input.requestId, true);
        return { status: 201, headers, jsonBody: { case: await service.store.view(record.id, actor) } };
      }
      const id = caseIdSchema.parse(rawId);
      if (!action && request.method === "GET") return { headers, jsonBody: { case: await service.store.view(id, actor, scope) } };
      if (!action && request.method === "DELETE") {
        await service.store.remove(id, actor);
        return { status: 204, headers };
      }
      if (action === "files" && request.method === "GET") {
        const fileId = caseIdSchema.parse(request.params.fileId);
        const access = await service.store.access(id, actor, scope);
        requireCase(!access.record.documentChat, 404, "document-not-retained", "Original documents are not retained for automatic document chats.");
        const file = access.record.files.find((f) => f.id === fileId && (!access.grant || access.grant.fileIds.includes(fileId)));
        requireCase(file, 404, "file-unavailable", "This source file is unavailable.");
        const bytes = await service.store.backend.read(`${id}/files/${fileId}`);
        requireCase(bytes, 404, "file-unavailable", "This source file is unavailable.");
        if (scope.review) await service.store.auditReview(id, actor, "read", access.grant!.revisionId);
        const current = await service.store.access(id, actor, scope);
        requireCase(JSON.stringify(current.grant) === JSON.stringify(access.grant), 403, "case-grant-changed", "Case sharing changed during this request.");
        return { headers: { ...headers, "Content-Type": file.mime, "Content-Length": String(bytes.length), "Content-Disposition": "inline" }, body: bytes };
      }
      if (action === "reference" && request.method === "POST") {
        const input = z.object({ conversationId: caseIdSchema, requestId: caseIdSchema }).strict().parse(await json());
        requireCase(deps.reference, 503, "case-reference-unavailable", "Conversation case links are not configured.");
        await deps.reference(service.store, id, actor, input.conversationId, input.requestId);
      } else if (action === "share" && request.method === "POST") {
        const input = caseShareSchema.parse(await json());
        requireCase(input.scope !== "review" || !input.enabled || settings.ENABLE_CASE_REVIEW === "true",
          503, "review-paused", "Developer review sharing is not enabled.");
        await service.store.share(id, actor, input.scope === "review" ? "review" : input.groupId, input.enabled);
      } else if (action === "notes" && request.method === "POST") {
        await service.store.note(id, actor, caseReviewInputSchema.parse(await json()));
      } else if (action === "cancel" && request.method === "POST") {
        await service.cancel(id, actor);
      } else {
        requireCase(processing, 503, "case-paused", "Document processing is paused.");
        if (["files", "redaction", "extract"].includes(action) && request.method === "PUT") {
          const fileId = caseIdSchema.parse(request.params.fileId);
          await service.store.owner(id, actor);
          const reader = request.body?.getReader();
          requireCase(reader, 400, "file-body", "Choose a JPEG, PNG or PDF to upload.");
          const chunks: Uint8Array[] = [];
          let size = 0;
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              size += value.length;
              requireCase(size <= caseLimits.bytes, 413, "file-size", "The upload exceeds 25 MB.");
              chunks.push(value);
            }
          } finally { await reader.cancel(); reader.releaseLock(); }
          if (action === "extract") {
            await service.extractDocumentChat(id, actor, fileId, Buffer.concat(chunks));
          } else if (action === "redaction") return {
            headers, jsonBody: { preview: await service.previewForRedaction(id, actor, fileId, Buffer.concat(chunks)) }
          };
          else await service.upload(id, actor, fileId, Buffer.concat(chunks), url.searchParams.get("redactionConfirmed") === "true");
        } else if (action === "ocr" && request.method === "POST") {
          await service.startOcr(id, actor, z.object({ requestId: caseIdSchema }).strict().parse(await json()).requestId);
        } else if (action === "confirm" && request.method === "POST") {
          await service.confirm(id, actor, caseConfirmSchema.parse(await json()));
        } else if (action === "analyze" && request.method === "POST") {
          await service.analyze(id, actor, caseAnalyzeSchema.parse(await json()));
        } else throw new CaseError(404, "case-route", "This case operation is unavailable.");
      }
      return { headers, jsonBody: { case: await service.store.view(id, actor, action === "notes" ? { review: true } : {}) } };
    } catch (error) {
      if (error instanceof CaseFileLimitsError) return { status: 422, headers, jsonBody: { error: error.message, code: "file-limits" } };
      if (error instanceof CaseError) return { status: error.status, headers, jsonBody: { error: error.message, code: error.code } };
      if (error instanceof ZodError) return { status: 400, headers, jsonBody: { error: "The case request did not match the supported contract." } };
      console.error("Case request failed", { type: error instanceof Error ? error.name : "unknown" });
      return { status: 503, headers, jsonBody: { error: "Case storage or processing is unavailable. No success is implied; refresh to reconcile the saved state before retrying." } };
    }
  };
}
