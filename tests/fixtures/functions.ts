import { app } from "@azure/functions";
import { appendFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { createHandlers } from "../../apps/api/src/http";
import { reserveRequest } from "../../apps/api/src/server/limits";
import { createCaseHandler } from "../../apps/api/src/cases-http";
import { azureCaseBackend, CaseStore } from "../../apps/api/src/server/case-store";
import { CaseService, type CaseServices } from "../../apps/api/src/server/case-service";
import { fixtureCasePlan, fixtureCaseServices, fixtureDocumentAnswer } from "./cases";
import { validateDocumentAnswer } from "../../apps/api/src/server/case-domain";
import { validateCaseUpload } from "../../apps/api/src/server/case-files";
import { caseIdSchema } from "../../packages/shared/src/cases-contract";
import { caseStorageNames } from "../../apps/api/src/server/case-config";
import { z } from "zod";
import { defaultChatStore } from "../../apps/api/src/server/chat-store";
import { caseReferenceRemover, caseReferenceWriter, documentConversationPreparer } from "../../apps/api/src/server/case-chat";
import { createRealtimeService } from "../../apps/api/src/server/realtime";
import { CaseWebFailure } from "../../apps/api/src/server/case-research";
import { createDemoMode } from "./demo/server";

const demo = process.env.PLUTO_DEMO_MODE === "true" ? createDemoMode(globalThis.fetch) : undefined;
const realtime = demo?.realtime ?? createRealtimeService(() => undefined);
globalThis.fetch = () => Promise.reject(new Error("External provider calls are forbidden in the test host."));
const record = (event: string) => appendFileSync(new URL("./events.jsonl", import.meta.url), `${JSON.stringify({ event })}\n`);
let caseWorkers = 0;
async function verifyTestAuth(token: string) {
  if (token === "test-google-token") return { sub: "test-user", email: "test@example.com", name: "Test Reader" };
  if (token === "case-reviewer-token") return { sub: "reviewer", email: "reviewer@example.test" };
  if (token === "case-outsider-token") return { sub: "outsider", email: "outsider@example.test" };
  const parts = token.split(".");
  if (parts.length === 3 && parts[2] === "pluto-test-sig") {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { sub?: string; email?: string; name?: string; email_verified?: boolean; exp?: number };
    if (payload.sub && payload.email && payload.email_verified === true && typeof payload.exp === "number" && payload.exp * 1000 > Date.now()) {
      return { sub: payload.sub, email: payload.email, name: payload.name };
    }
  }
  throw new Error("Invalid test token");
}
const caseServices: CaseServices = {
  ...fixtureCaseServices, validateFile: validateCaseUpload,
  providers: () => ({ ...fixtureCaseServices.providers(), CASE_ENFORCE_BUDGETS: "false",
    CASE_DAILY_ALLOWANCE_INR: undefined, CASE_USER_DAILY_ALLOWANCE_INR: undefined, rates: undefined }),
  submitOcr: async (...args) => { record("case-ocr"); return fixtureCaseServices.submitOcr(...args); },
  model: async (...args) => {
    record(`case-model-${args[0].kind}`);
    if (args[0].kind === "plan" && args[0].question === "Synthetic composer cancellation question.") {
      await delay(15000, undefined, { signal: args[2] });
    }
    if (args[0].kind === "plan" && args[0].question === "Synthetic web-limit fallback question.") {
      return { value: { ...fixtureCasePlan, webQuery: "synthetic web limit fallback" }, usage: { inputTokens: 200, outputTokens: 150 } };
    }
    if (args[0].kind === "answer" && args[0].question === "Synthetic web-limit fallback question.") {
      const value = structuredClone(fixtureDocumentAnswer);
      value.answer[1].evidenceRefs = ["B1"];
      value.answer.push({ text: "The sheet reports Hb 15 g/dL.", caseRefs: ["C1"], evidenceRefs: ["B1"] });
      return { ...validateDocumentAnswer(value, args[0].revision, args[0].evidence ?? []), usage: { inputTokens: 200, outputTokens: 150 } };
    }
    const result = await fixtureCaseServices.model(...args);
    if (args[0].kind === "answer" && "answer" in result.value) {
      const value = structuredClone(result.value);
      value.answer.push({ text: "More information would help clarify your question.", caseRefs: [], evidenceRefs: [] });
      return { ...validateDocumentAnswer(value, args[0].revision, args[0].evidence ?? []), usage: result.usage };
    }
    return args[0].kind === "plan"
      ? { ...result, value: { ...fixtureCasePlan, factRefs: ["C1", "C1"] } }
      : result;
  },
  web: async (...args) => {
    record("case-web");
    if (args[0] === "synthetic web limit fallback") {
      throw new CaseWebFailure("web-search-budget", "Synthetic web search allowance exceeded.", { inputTokens: 200, outputTokens: 150, searches: 6 });
    }
    return fixtureCaseServices.web(...args);
  }
};
const caseService = new CaseService(new CaseStore(azureCaseBackend(process.env.CASE_STORAGE_CONNECTION_STRING!), async (userId, groupId) => {
  return (await defaultChatStore.assertMember(userId, groupId))?.type === "group";
}, Date.now, caseReferenceRemover(defaultChatStore, realtime)), demo ? demo.slowDocuments(caseServices) : caseServices);
const casesHandler = createCaseHandler({
  settings: () => ({ ENABLE_CASE_ANALYSIS: "true", ENABLE_CASE_REVIEW: "true", CASE_REVIEWER_SUBJECTS: ["reviewer"], GOOGLE_CLIENT_ID: "test-google-client-id" }),
  service: () => caseService,
  verifyAuth: verifyTestAuth,
  reference: caseReferenceWriter(defaultChatStore, realtime),
  prepareDocumentConversation: documentConversationPreparer(defaultChatStore)
});
const handlers = createHandlers({
  getConfig: () => ({ CHAT_ENABLED: "true", ENABLE_WEB_SEARCH: "true", GOOGLE_CLIENT_ID: "test-google-client-id" }),
  reserveRequest,
  async getBookAsset(request) {
    if (request.releaseId !== "a".repeat(64) || request.id !== "c".repeat(64)) return undefined;
    return Buffer.from([255, 216, 255, 1, 255, 217]);
  },
  verifyAuth: verifyTestAuth,
  async runChat(request, emit, signal, onMetrics) {
    record("started");
    signal.addEventListener("abort", () => record("aborted"), { once: true });
    if (request.question === "fail") throw new Error("Simulated provider failure");
    const combined = request.includeWeb && request.answerFormat === "combined";
    if (request.includeWeb && !combined) {
      emit({ type: "start", section: "web" });
      emit({ type: "delta", section: "web", text: "A deterministic website finding from the test fixture." });
      emit({ type: "sources", section: "web", sources: [{ kind: "web", id: "W1", title: "Mock website", url: "https://example.test/medical" }] });
      emit({ type: "section-done", section: "web" });
    }
    const section = combined ? "combined" : "books";
    emit({ type: "start", section });
    emit({ type: "delta", section, text: `Local Functions streaming is working. [B1]${combined ? " [W1]" : ""}` });
    await delay(request.question === "slow" ? 3000 : 350, undefined, { signal });
    onMetrics?.({ bookHits: 1, inputTokens: 120, outputTokens: 45 });
    emit({ type: "sources", section, sources: [
      { kind: "books", id: "B1", title: "Local mock book" },
      ...(combined ? [{ kind: "web" as const, id: "W1", title: "Mock website", url: "https://example.test/medical" }] : [])
    ] });
    emit({ type: "section-done", section });
    emit({ type: "done" });
    record("finished");
  },
  ...demo?.dependencies
});

app.setup({ enableHttpStream: true });
app.http("cases", { route: "cases/{id?}/{action?}/{fileId?}", methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: casesHandler });
app.storageQueue("caseJobs", {
  queueName: caseStorageNames.queue, connection: "CASE_STORAGE_CONNECTION_STRING",
  handler: async (raw: unknown) => {
    const job = z.object({ caseId: caseIdSchema, jobId: caseIdSchema }).parse(raw);
    caseWorkers++;
    try { await caseService.work(job.caseId, job.jobId); }
    finally { caseWorkers--; }
  }
});
app.timer("caseOutbox", { schedule: "*/2 * * * * *", handler: async () => { await caseService.maintenance(); } });
app.http("chat", { route: "chat", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.chat });
app.http("rooms", { route: "rooms/{action?}", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.rooms });
app.http("roomMessages", { route: "rooms/{id}/messages/{messageId?}", methods: ["POST", "PATCH", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: demo ? demo.withReplies(handlers.roomMessages) : handlers.roomMessages });
app.http("conversations", { route: "conversations/{id?}", methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: handlers.conversations });
app.http("realtimeNegotiate", { route: "realtime/negotiate", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.realtimeNegotiate });
app.http("roomInvites", { route: "rooms/{id}/invites", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomInvites });
app.http("roomMembers", { route: "rooms/{id}/members/{memberId?}", methods: ["GET", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomMembers });
app.http("conversationMessages", { route: "conversations/{id}/messages", methods: ["GET", "OPTIONS"], authLevel: "anonymous", handler: handlers.conversationMessages });
app.http("bookAssets", { route: "book-assets/{releaseId}/{id}/{variant}", methods: ["GET", "OPTIONS"], authLevel: "anonymous", handler: handlers.bookAssets });
app.http("feedback", { route: "feedback", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.feedback });
app.http("profile", { route: "profile", methods: ["GET", "POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.profile });
app.http("track", { route: "track", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.track });
app.http("health", {
  route: "health", methods: ["GET", "OPTIONS"], authLevel: "anonymous",
  async handler(request) {
    const response = await handlers.health(request);
    const headers = new Headers(response.headers);
    headers.set("X-Pluto-Test-Host", "true");
    headers.set("X-Pluto-Case-Workers", String(caseWorkers));
    return { ...response, headers };
  }
});
if (demo) {
  app.http("roomBlocks", { route: "rooms/{id}/blocks/{blockedId?}", methods: ["GET", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomBlocks });
  app.http("roomAsk", { route: "rooms/{id}/ask", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomAsk });
  app.http("demoImages", { route: "demo-images/{name}", methods: ["GET", "OPTIONS"], authLevel: "anonymous", handler: demo.images });
}
