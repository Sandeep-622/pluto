import { HttpRequest } from "@azure/functions";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCaseHandler } from "../apps/api/src/cases-http";
import { userIdFor } from "../apps/api/src/server/analytics";
import { caseFixture } from "./fixtures/cases";
import type { CaseSettings } from "../apps/api/src/server/case-config";
import { CaseError } from "../apps/api/src/server/case-domain";

beforeEach(() => vi.stubEnv("ALLOWED_ORIGINS", "http://localhost:3201"));
afterEach(() => vi.unstubAllEnvs());
function fixture() {
  const f = caseFixture();
  const settings: CaseSettings = { ENABLE_CASE_ANALYSIS: "true", ENABLE_CASE_REVIEW: "true",
    CASE_REVIEWER_SUBJECTS: ["reviewer"], GOOGLE_CLIENT_ID: "test-google-client-id" };
  const prepareDocumentConversation = vi.fn(async () => undefined), reference = vi.fn(async () => undefined);
  const handler = createCaseHandler({ settings: () => settings, service: () => f.service, prepareDocumentConversation, reference, verifyAuth: async (token) => {
    if (token === "invalid") throw new Error("Invalid token");
    return { sub: token, email: `${token}@example.test` };
  } });
  const request = (id = "", action = "", body?: unknown, token = "owner", method = "POST") => handler(new HttpRequest({
    url: `http://localhost:7071/api/cases/${id}/${action}`, method, params: { id, action, fileId: randomUUID() },
    headers: { origin: "http://localhost:3201", authorization: token ? `Bearer ${token}` : "", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: { string: JSON.stringify(body) } })
  }));
  return { ...f, request, settings, prepareDocumentConversation, reference };
}
describe("case HTTP authorization and confirmation boundaries", () => {
  it.each(["owner", "another-account", "reviewer"])("enables document processing for signed-in account %s without enrollment", async (token) => {
    const f = fixture();
    const response = await f.request("capabilities", "", undefined, token, "GET");
    expect(response.status ?? 200).toBe(200);
    expect(response.jsonBody).toMatchObject({ enabled: true, reviewer: token === "reviewer" });
    expect(f.backend.records.size).toBe(0);
  });
  it("still requires valid sign-in and honors the processing pause", async () => {
    const f = fixture();
    expect((await f.request("capabilities", "", undefined, "", "GET")).status).toBe(401);
    expect((await f.request("capabilities", "", undefined, "invalid", "GET")).status).toBe(401);
    f.settings.ENABLE_CASE_ANALYSIS = "false";
    expect((await f.request("capabilities", "", undefined, "another-account", "GET")).jsonBody).toMatchObject({ enabled: false });
  });
  it("lets any signed-in account create document state with consent and its own durable conversation", async () => {
    const f = fixture();
    const body = { requestId: randomUUID(), conversationId: randomUUID(), question: "Explain the reported findings.", processingConsent: true, lawfulUpload: true, includeWeb: true };
    expect((await f.request("chat", "", { ...body, processingConsent: false })).status).toBe(400);
    expect((await f.request("chat", "", body, "")).status).toBe(401);
    expect((await f.request("chat", "", body, "invalid")).status).toBe(401);
    f.prepareDocumentConversation.mockImplementationOnce(async () => { throw new CaseError(403, "document-private", "Private chats only."); });
    expect((await f.request("chat", "", body)).status).toBe(403);
    expect(f.backend.records.size).toBe(0);
    expect((await f.request("chat", "", body)).status).toBe(201);
    expect(f.reference).toHaveBeenCalledTimes(1);
    const actor = { id: userIdFor("owner"), reviewer: false };
    expect((await f.store.view(body.requestId, actor)).question).toBe(body.question);
    expect((await f.request(body.requestId, "", undefined, "outsider", "GET")).status).toBe(403);
    const files = await f.request(body.requestId, "files", undefined, "owner", "GET");
    expect(files.status).toBe(404);
    const otherBody = { ...body, requestId: randomUUID(), conversationId: randomUUID() };
    expect((await f.request("chat", "", otherBody, "another-account")).status).toBe(201);
    expect((await f.request(otherBody.requestId, "", undefined, "owner", "GET")).status).toBe(403);
    expect((await f.request(otherBody.requestId, "", undefined, "owner", "DELETE")).status).toBe(403);
    expect(f.reference).toHaveBeenCalledTimes(2);
  });
  it("rejects invalid authentication or consent but lets any signed-in account create a manual case", async () => {
    const f = fixture();
    const body = { requestId: randomUUID(), originalOcrConsent: true, lawfulUpload: true };
    expect((await f.request("", "", body, "")).status).toBe(401);
    expect((await f.request("", "", body, "invalid")).status).toBe(401);
    expect((await f.request("", "", { ...body, originalOcrConsent: false })).status).toBe(400);
    expect((await f.request("", "", { requestId: body.requestId, deidentified: true, lawfulUpload: true })).status).toBe(400);
    expect(f.backend.records.size).toBe(0);
    expect((await f.request("", "", body, "another-account")).status).toBe(201);
    expect((await f.backend.get(body.requestId))!.record.requiresRedaction).toBe(true);
  });
  it("requires the literal all-page review and query approval contracts at the HTTP boundary", async () => {
    const f = fixture(), id = randomUUID();
    await f.store.create({ id: userIdFor("owner"), reviewer: false }, id);
    expect((await f.request(id, "confirm", { requestId: randomUUID(), pages: [{ id: "p1", text: "Hb 8.5" }], checkedAllPages: false })).status).toBe(400);
    expect((await f.request(id, "analyze", { requestId: randomUUID(), query: "anemia evaluation", approved: false })).status).toBe(400);
    expect(f.backend.reservations.size).toBe(0);
  });
  it("keeps authorized reads and deletion available while new processing is disabled", async () => {
    const f = fixture(), id = randomUUID();
    await f.store.create({ id: userIdFor("owner"), reviewer: false }, id);
    f.settings.ENABLE_CASE_ANALYSIS = "false";
    expect((await f.request(id, "", undefined, "owner", "GET")).status ?? 200).toBe(200);
    expect((await f.request(id, "", undefined, "outsider", "GET")).status).toBe(403);
    expect((await f.request("", "", { requestId: randomUUID(), originalOcrConsent: true, lawfulUpload: true })).status).toBe(503);
    expect((await f.request("chat", "", { requestId: randomUUID(), conversationId: randomUUID(), question: "Explain these findings.", processingConsent: true, lawfulUpload: true, includeWeb: false }, "another-account")).status).toBe(503);
    expect((await f.request(id, "", undefined, "owner", "DELETE")).status).toBe(204);
  });
});
