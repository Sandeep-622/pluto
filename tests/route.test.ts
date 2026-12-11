import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpRequest, HttpResponse } from "@azure/functions";
import { createHandlers } from "@api/http";
import type { ProfileResponse, VerificationResponse } from "../src/lib/contract";
import type { SaveVerificationResult } from "@api/server/verification";
import { resetVerificationSubmissions } from "@api/server/limits";
import { ForbiddenConversationError, type ChatStore } from "@api/server/chat-store";

const config = (): { CHAT_ENABLED: "true" | "false"; ENABLE_WEB_SEARCH: "true" | "false"; GOOGLE_CLIENT_ID: string } => ({
  CHAT_ENABLED: "true",
  ENABLE_WEB_SEARCH: "true",
  GOOGLE_CLIENT_ID: "test-google-client-id"
});
const model = vi.fn();
const release = vi.fn();
const reserve = vi.fn(() => release);
const getConfig = vi.fn(config);
const verifyAuth = vi.fn(async () => ({ sub: "google-user-123", email: "reader@example.com", name: "Reader" }));
const recordAnalytics = vi.fn(async () => undefined);
const recordFeedback = vi.fn(async () => undefined);
const getProfile = vi.fn(async (): Promise<ProfileResponse | undefined> => ({ completed: false }));
const saveProfile = vi.fn(async () => true);
const recordTrack = vi.fn(async () => undefined);
const getVerification = vi.fn(async (): Promise<VerificationResponse | undefined> => ({ status: "not_verified" }));
const saveVerification = vi.fn(async (): Promise<SaveVerificationResult> => ({ ok: true, verification: { status: "pending" } }));
const handlers = createHandlers({ runChat: model, reserveRequest: reserve, getConfig, verifyAuth, recordAnalytics, recordFeedback, getProfile, saveProfile, recordTrack, getVerification, saveVerification });

function request(body: unknown, headers: Record<string, string> = {}) {
  return new HttpRequest({
    url: "http://localhost:7071/api/chat",
    method: "POST",
    headers: { origin: "http://localhost:3201", "content-type": "application/json", authorization: "Bearer valid-test-token", ...headers },
    body: { string: JSON.stringify(body) }
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ALLOWED_ORIGINS", "http://localhost:3201");
  getConfig.mockImplementation(config);
  reserve.mockImplementation(() => release);
  verifyAuth.mockResolvedValue({ sub: "google-user-123", email: "reader@example.com", name: "Reader" });
  model.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("Functions request boundary", () => {
  it("requires a valid Google Bearer token on chat requests", async () => {
    const missing = await handlers.chat(new HttpRequest({
      url: "http://localhost:7071/api/chat",
      method: "POST",
      headers: { origin: "http://localhost:3201", "content-type": "application/json" },
      body: { string: JSON.stringify({ question: "hello" }) }
    }));
    expect(missing.status).toBe(401);
    expect(missing.headers).toMatchObject({ "Access-Control-Allow-Origin": "http://localhost:3201" });

    verifyAuth.mockRejectedValueOnce(new Error("expired"));
    const expired = await handlers.chat(request({ question: "hello" }));
    expect(expired.status).toBe(401);
    expect(model).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
  });

  it.each([{ question: "" }, { question: "a".repeat(2001) }, { question: "hello", includeWeb: "true" }, { question: "hello", endpoint: "https://untrusted.example" }])("rejects invalid input without calling upstream", async (body) => {
    expect((await handlers.chat(request(body))).status).toBe(400);
    expect(model).not.toHaveBeenCalled();
  });

  it("bounds actual body size and includes CORS on allowed-origin errors", async () => {
    const response = await handlers.chat(request({ question: "a".repeat(70000) }));
    expect(response.status).toBe(400);
    expect(response.headers).toMatchObject({ "Access-Control-Allow-Origin": "http://localhost:3201" });
    expect(model).not.toHaveBeenCalled();
  });

  it("allows configured preflight with authorization and blocks lookalike origins and unauthorized headers", async () => {
    const preflight = new HttpRequest({ url: "http://localhost:7071/api/chat", method: "OPTIONS", headers: { origin: "http://localhost:3201", "access-control-request-method": "POST", "access-control-request-headers": "content-type, authorization" } });
    expect((await handlers.chat(preflight)).status).toBe(204);
    expect((await handlers.chat(request({ question: "hello" }, { origin: "http://localhost:3201.evil.example" }))).status).toBe(403);
    preflight.headers.set("access-control-request-headers", "x-api-key");
    expect((await handlers.chat(preflight)).status).toBe(403);
    expect(model).not.toHaveBeenCalled();
  });

  it("fails closed without allowed origins and reports paused/unconfigured backends", async () => {
    vi.stubEnv("ALLOWED_ORIGINS", "");
    expect((await handlers.chat(request({ question: "hello" }))).status).toBe(503);
    vi.stubEnv("ALLOWED_ORIGINS", "http://localhost:3201");
    getConfig.mockImplementation(() => { throw new Error("unconfigured"); });
    expect((await handlers.chat(request({ question: "hello" }))).status).toBe(503);
    getConfig.mockReturnValue({ CHAT_ENABLED: "false", ENABLE_WEB_SEARCH: "true", GOOGLE_CLIENT_ID: "test-google-client-id" });
    expect((await handlers.chat(request({ question: "hello" }))).status).toBe(503);
    expect(model).not.toHaveBeenCalled();
  });

  it("scopes rate limits by verified Google user sub, not client headers", async () => {
    model.mockImplementation(async (_request, emit) => emit({ type: "done" }));
    const response = await handlers.chat(request({ question: "hello" }, { "x-arr-clientip": "attacker-controlled" }));
    await new HttpResponse(response).text();
    expect(verifyAuth).toHaveBeenCalledWith("valid-test-token", "test-google-client-id");
    expect(reserve).toHaveBeenCalledWith("google-user-123");
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("streams before generation completes and aborts on stream cancellation", async () => {
    let activeSignal: AbortSignal | undefined;
    model.mockImplementation(async (_request, emit, signal) => {
      activeSignal = signal;
      emit({ type: "delta", section: "books", text: "first" });
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    });
    const response = await handlers.chat(request({ question: "hello" }));
    const body = new HttpResponse(response).body;
    if (!body) throw new Error("Expected a streaming body");
    const reader = body.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain("first");
    expect(release).not.toHaveBeenCalled();
    await reader.cancel();
    expect(activeSignal?.aborted).toBe(true);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("reports generation failure and releases admission", async () => {
    model.mockRejectedValue(new Error("provider error"));
    const response = await handlers.chat(request({ question: "hello" }));
    expect(await new HttpResponse(response).text()).toContain('"type":"error"');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("bounds stalled work with a deadline and releases admission", async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
    model.mockImplementation(async (_request, _emit, signal) => {
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    });
    const response = await handlers.chat(request({ question: "hello" }));
    expect(timeout).toHaveBeenCalledWith(190000);
    deadline.abort();
    expect(await new HttpResponse(response).text()).toBe("");
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("rejects busy requests before running a provider", async () => {
    const busy = createHandlers({ runChat: model, reserveRequest: () => undefined, getConfig, verifyAuth, recordAnalytics, recordFeedback });
    expect((await busy.chat(request({ question: "hello" }))).status).toBe(429);
    expect(model).not.toHaveBeenCalled();
  });

  it("records analytics after chat completes", async () => {
    model.mockImplementation(async (_request, emit, _signal, onMetrics) => {
      onMetrics?.({ bookHits: 3, inputTokens: 150, outputTokens: 60 });
      emit({ type: "done" });
    });
    const chatResponse = await handlers.chat(request({ question: "headache" }));
    await new HttpResponse(chatResponse).text();
    expect(recordAnalytics).toHaveBeenCalledWith(expect.objectContaining({
      userSub: "google-user-123",
      userEmail: "reader@example.com",
      status: "complete",
      bookHits: 3,
      inputTokens: 150,
      outputTokens: 60
    }));
  });

  it("passes tracking ids and derived stream metrics to analytics", async () => {
    model.mockImplementation(async (_request, emit, _signal, onMetrics) => {
      emit({ type: "start", section: "web" });
      emit({ type: "delta", section: "web", text: "abcd" });
      emit({ type: "sources", section: "web", sources: [{ kind: "web", id: "W1", title: "A", url: "https://example.test/a" }, { kind: "web", id: "W2", title: "B", url: "https://example.test/b" }] });
      emit({ type: "error", section: "books", message: "failed" });
      onMetrics?.({ bookHits: 0 });
      emit({ type: "done" });
    });
    const ids = { messageId: "message-0001", sessionId: "session-0001", conversationId: "conv-00001" };
    await new HttpResponse(await handlers.chat(request({ question: "headache", includeWeb: true, ...ids }))).text();
    expect(recordAnalytics).toHaveBeenCalledWith(expect.objectContaining({
      ...ids, webHits: 2, answerChars: 4, errorSections: "books", noEvidence: false, status: "error"
    }));
    const [entry] = recordAnalytics.mock.calls[0] as unknown as [{ timeToFirstTokenMs?: number }];
    expect(entry.timeToFirstTokenMs).toBeGreaterThanOrEqual(0);
  });

  it("flags answers with no supporting book passages", async () => {
    model.mockImplementation(async (_request, emit) => { emit({ type: "delta", section: "books", text: "none found" }); emit({ type: "done" }); });
    await new HttpResponse(await handlers.chat(request({ question: "obscure" }))).text();
    expect(recordAnalytics).toHaveBeenCalledWith(expect.objectContaining({ noEvidence: true, bookHits: 0 }));
  });
  it("accepts combined formatting and counts actual website sources in mixed-source analytics", async () => {
    model.mockImplementation(async (_request, emit) => {
      emit({ type: "delta", section: "combined", text: "A web-supported answer. [W1]" });
      emit({ type: "sources", section: "combined", sources: [
        { kind: "web", id: "W1", title: "Website", url: "https://education.example.org/topic" }
      ] });
      emit({ type: "section-done", section: "combined" });
      emit({ type: "done" });
    });
    const response = await handlers.chat(request({ question: "Explain this topic", includeWeb: true, answerFormat: "combined" }));
    expect(new HttpResponse(response).status).toBe(200);
    const text = await new HttpResponse(response).text();
    expect(model.mock.calls[0][0]).toMatchObject({ answerFormat: "combined" });
    expect(text).toContain('"section":"combined"');
    expect(recordAnalytics).toHaveBeenCalledWith(expect.objectContaining({ webHits: 1, noEvidence: false, status: "complete" }));
  });

  it("rejects malformed tracking ids on chat", async () => {
    expect((await handlers.chat(request({ question: "hello", sessionId: "bad id!" }))).status).toBe(400);
    expect(model).not.toHaveBeenCalled();
  });

  it("serves and saves the one-time profile for the verified user only", async () => {
    const url = "http://localhost:7071/api/profile";
    const headers = { origin: "http://localhost:3201", "content-type": "application/json", authorization: "Bearer valid-test-token" };
    expect((await handlers.profile(new HttpRequest({ url, method: "GET", headers: { origin: headers.origin } }))).status).toBe(401);

    const first = await handlers.profile(new HttpRequest({ url, method: "GET", headers }));
    expect(first.status).toBe(200);
    expect(first.jsonBody).toEqual({ completed: false });
    expect(getProfile).toHaveBeenCalledWith({ sub: "google-user-123", email: "reader@example.com" });

    const post = (body: unknown) => handlers.profile(new HttpRequest({ url, method: "POST", headers, body: { string: JSON.stringify(body) } }));
    expect((await post({ role: "astronaut", ageBand: "18_24" })).status).toBe(400);
    expect((await post({ role: "doctor", ageBand: "18_24", userId: "someone-else" })).status).toBe(400);
    expect(saveProfile).not.toHaveBeenCalled();
    const saved = await post({ role: "doctor", ageBand: "35_44" });
    expect(saved.status).toBe(200);
    expect(saved.jsonBody).toEqual({ completed: true, role: "doctor", ageBand: "35_44" });
    expect(saveProfile).toHaveBeenCalledWith({ sub: "google-user-123", email: "reader@example.com" }, { role: "doctor", ageBand: "35_44" });

    saveProfile.mockResolvedValueOnce(false);
    expect((await post({ role: "doctor", ageBand: "35_44" })).status).toBe(503);
    getProfile.mockResolvedValueOnce(undefined);
    expect((await handlers.profile(new HttpRequest({ url, method: "GET", headers }))).status).toBe(503);
  });

  it("allows GET and POST preflight on profile only", async () => {
    const preflight = (method: string) => new HttpRequest({ url: "http://localhost:7071/api/profile", method: "OPTIONS", headers: { origin: "http://localhost:3201", "access-control-request-method": method, "access-control-request-headers": "authorization" } });
    for (const method of ["GET", "POST"]) expect((await handlers.profile(preflight(method))).status).toBe(204);
    expect((await handlers.profile(preflight("DELETE"))).status).toBe(403);
    expect((await handlers.track(preflight("GET"))).status).toBe(403);
    const put = new HttpRequest({ url: "http://localhost:7071/api/profile", method: "PUT", headers: { origin: "http://localhost:3201" } });
    expect((await handlers.profile(put)).status).toBe(405);
  });

  it("validates and records session and UI tracking events", async () => {
    const send = (body: unknown, authorization = "Bearer valid-test-token") => handlers.track(new HttpRequest({
      url: "http://localhost:7071/api/track", method: "POST",
      headers: { origin: "http://localhost:3201", "content-type": "application/json", authorization },
      body: { string: JSON.stringify(body) }
    }));
    expect((await send({ type: "session_heartbeat", sessionId: "session-0001", activeSeconds: 30 }, "")).status).toBe(401);
    expect((await send({ type: "session_heartbeat", sessionId: "session-0001", activeSeconds: -1 })).status).toBe(400);
    expect((await send({ type: "ui", sessionId: "session-0001", name: "drop_table" })).status).toBe(400);
    expect((await send({ type: "session_start", sessionId: "session-0001", device: "fridge" })).status).toBe(400);
    expect(recordTrack).not.toHaveBeenCalled();
    const ok = await send({ type: "session_start", sessionId: "session-0001", device: "mobile", locale: "en-IN" });
    expect(ok.status).toBe(204);
    expect(recordTrack).toHaveBeenCalledWith({ sub: "google-user-123", email: "reader@example.com" }, { type: "session_start", sessionId: "session-0001", device: "mobile", locale: "en-IN" });
    expect((await send({ type: "ui", sessionId: "session-0001", name: "suggestion_clicked", detail: "Understand a symptom" })).status).toBe(204);
  });

  it("requires auth and validates payloads on POST /api/feedback", async () => {
    const unauth = await handlers.feedback(new HttpRequest({
      url: "http://localhost:7071/api/feedback",
      method: "POST",
      headers: { origin: "http://localhost:3201", "content-type": "application/json" },
      body: { string: JSON.stringify({ messageId: "msg-1", feedback: "helpful" }) }
    }));
    expect(unauth.status).toBe(401);

    const bad = await handlers.feedback(new HttpRequest({
      url: "http://localhost:7071/api/feedback",
      method: "POST",
      headers: { origin: "http://localhost:3201", "content-type": "application/json", authorization: "Bearer valid-test-token" },
      body: { string: JSON.stringify({ messageId: "msg-1", feedback: "awesome" }) }
    }));
    expect(bad.status).toBe(400);

    const ok = await handlers.feedback(new HttpRequest({
      url: "http://localhost:7071/api/feedback",
      method: "POST",
      headers: { origin: "http://localhost:3201", "content-type": "application/json", authorization: "Bearer valid-test-token" },
      body: { string: JSON.stringify({ messageId: "msg-1", feedback: "not_helpful", includeWeb: true }) }
    }));
    expect(ok.status).toBe(200);
    expect(recordFeedback).toHaveBeenCalledWith({
      userSub: "google-user-123",
      userEmail: "reader@example.com",
      messageId: "msg-1",
      feedback: "not_helpful",
      includeWeb: true
    });
  });

  describe("doctor verification", () => {
    beforeEach(() => { resetVerificationSubmissions(); });
    const url = "http://localhost:7071/api/verification";
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const details = {
      fullName: "Dr Asha Rao", phone: "+91 98765 43210", specialty: "Cardiology", hospital: "City Hospital",
      registrationNumber: "KMC-12345", council: "Karnataka Medical Council", registrationYear: "2015", consent: true
    };
    async function upload(fields: { details?: unknown; certificate?: Uint8Array<ArrayBuffer>; idProof?: Uint8Array<ArrayBuffer> }, authorization = "Bearer valid-test-token") {
      const form = new FormData();
      if (fields.details !== undefined) form.set("details", JSON.stringify(fields.details));
      if (fields.certificate) form.set("certificate", new Blob([fields.certificate]), "certificate.pdf");
      if (fields.idProof) form.set("idProof", new Blob([fields.idProof]), "id.png");
      const encoded = new Request(url, { method: "POST", body: form });
      return handlers.verification(new HttpRequest({
        url, method: "POST",
        headers: { origin: "http://localhost:3201", "content-type": encoded.headers.get("content-type")!, authorization },
        body: { bytes: new Uint8Array(await encoded.arrayBuffer()) }
      }));
    }

    it("returns the signed-in user's status only", async () => {
      expect((await handlers.verification(new HttpRequest({ url, method: "GET", headers: { origin: "http://localhost:3201" } }))).status).toBe(401);
      const status = await handlers.verification(new HttpRequest({ url, method: "GET", headers: { origin: "http://localhost:3201", authorization: "Bearer valid-test-token" } }));
      expect(status.status).toBe(200);
      expect(status.jsonBody).toEqual({ status: "not_verified" });
      expect(getVerification).toHaveBeenCalledWith({ sub: "google-user-123", email: "reader@example.com" });
      getVerification.mockResolvedValueOnce(undefined);
      expect((await handlers.verification(new HttpRequest({ url, method: "GET", headers: { origin: "http://localhost:3201", authorization: "Bearer valid-test-token" } }))).status).toBe(503);
    });

    it("saves complete submissions with both documents", async () => {
      const response = await upload({ details, certificate: pdf, idProof: png });
      expect(response.status).toBe(200);
      expect(response.jsonBody).toEqual({ status: "pending" });
      const [user, saved, documents] = saveVerification.mock.calls[0] as unknown as [unknown, Record<string, unknown>, { kind: string; type: string; name: string }[]];
      expect(user).toEqual({ sub: "google-user-123", email: "reader@example.com" });
      expect(saved).toMatchObject({ fullName: "Dr Asha Rao", registrationYear: 2015, consent: true });
      expect(documents.map(({ kind, type, name }) => ({ kind, type, name }))).toEqual([
        { kind: "certificate", type: "application/pdf", name: "certificate.pdf" },
        { kind: "idProof", type: "image/png", name: "id.png" }
      ]);
    });

    it("rejects missing consent, invalid fields and unsafe documents before saving", async () => {
      expect((await upload({ details, certificate: pdf, idProof: png }, "")).status).toBe(401);
      expect((await upload({ details: { ...details, consent: false }, certificate: pdf, idProof: png })).status).toBe(400);
      expect((await upload({ details: { ...details, consent: undefined }, certificate: pdf, idProof: png })).status).toBe(400);
      expect((await upload({ details: { ...details, council: "Moon Medical Council" }, certificate: pdf, idProof: png })).status).toBe(400);
      expect((await upload({ details: { ...details, registrationYear: "1800" }, certificate: pdf, idProof: png })).status).toBe(400);
      expect((await upload({ details: { ...details, userId: "someone-else" }, certificate: pdf, idProof: png })).status).toBe(400);
      expect((await upload({ details, certificate: pdf })).status).toBe(400);
      expect((await upload({ details, certificate: new TextEncoder().encode("<script>alert(1)</script>"), idProof: png })).status).toBe(415);
      expect((await upload({ details, certificate: new Uint8Array(10 * 1024 * 1024 + 1).fill(0x25), idProof: png })).status).toBe(413);
      const json = await handlers.verification(new HttpRequest({ url, method: "POST", headers: { origin: "http://localhost:3201", "content-type": "application/json", authorization: "Bearer valid-test-token" }, body: { string: JSON.stringify(details) } }));
      expect(json.status).toBe(415);
      expect(saveVerification).not.toHaveBeenCalled();
    });

    it("maps storage outcomes to clear errors", async () => {
      saveVerification.mockResolvedValueOnce({ ok: false, reason: "already_verified" });
      expect((await upload({ details, certificate: pdf, idProof: png })).status).toBe(409);
      saveVerification.mockResolvedValueOnce({ ok: false, reason: "unavailable" });
      expect((await upload({ details, certificate: pdf, idProof: png })).status).toBe(503);
      saveVerification.mockResolvedValueOnce({ ok: false, reason: "failed" });
      expect((await upload({ details, certificate: pdf, idProof: png })).status).toBe(503);
    });

    it("limits how many submissions one account can make in an hour", async () => {
      for (let attempt = 0; attempt < 10; attempt += 1) expect((await upload({ details, certificate: pdf, idProof: png })).status).toBe(200);
      const limited = await upload({ details, certificate: pdf, idProof: png });
      expect(limited.status).toBe(429);
      expect(limited.headers).toMatchObject({ "Retry-After": "3600" });
      expect(saveVerification).toHaveBeenCalledTimes(10);
    });
  });

  it("exposes conversation CRUD, message listing, import, and server-side chat persistence", async () => {
    const sampleSummary = {
      id: "conv-12345678",
      type: "direct" as const,
      title: "Saved chat",
      role: "owner" as const,
      createdAt: 1000,
      updatedAt: 2000,
      memberCount: 1
    };
    const mockStore: ChatStore = {
      isAvailable: vi.fn(() => true),
      listConversations: vi.fn(async () => [sampleSummary]),
      assertMember: vi.fn(async () => sampleSummary),
      ensureDirectConversation: vi.fn(async () => sampleSummary),
      listMessages: vi.fn(async () => ({ messages: [], nextCursor: undefined })),
      appendMessage: vi.fn(async (_user, _convId, msg) => ({ ...msg, seq: "0000000001000_0001_m", createdAt: 1000 })),
      updateMessage: vi.fn(async () => undefined),
      updateFeedback: vi.fn(async () => true),
      renameConversation: vi.fn(async (_uid: string, id: string, title: string) => ({ ...sampleSummary, id, title, updatedAt: 3000 })),
      deleteConversation: vi.fn(async () => true),
      importConversations: vi.fn(async () => ({ imported: 1 })),
      createGroupRoom: vi.fn(async (_user, title) => ({ ...sampleSummary, id: "room-12345678", type: "group" as const, title })),
      listRoomMembers: vi.fn(async () => [{ userId: "u1", displayName: "Reader", role: "owner" as const, joinedAt: 1000 }]),
      createRoomInvite: vi.fn(async () => ({ code: "invite-code-123456", expiresAt: 9999999 })),
      joinRoomByInvite: vi.fn(async () => ({ conversation: { ...sampleSummary, id: "room-12345678", type: "group" as const, role: "member" as const, memberCount: 2 }, alreadyMember: false })),
      removeRoomMember: vi.fn(async () => ({ ok: true as const })),
      listRoomBlocks: vi.fn(async () => ({ ok: true as const, blocks: [] })),
      unblockRoomMember: vi.fn(async () => ({ ok: true as const })),
      tryAcquireBotLock: vi.fn(async () => "lock-1"),
      releaseBotLock: vi.fn(async () => undefined),
      purgeExpired: vi.fn(async () => ({ conversationsPurged: 0, messagesPurged: 0, invitesPurged: 0 }))
    };
    const cloudHandlers = createHandlers({
      runChat: model,
      reserveRequest: reserve,
      getConfig,
      verifyAuth,
      recordAnalytics,
      recordFeedback,
      getProfile,
      saveProfile,
      recordTrack,
      chatStore: mockStore
    });
    const authHeaders = { origin: "http://localhost:3201", authorization: "Bearer valid-test-token" };

    // List conversations
    const listRes = await cloudHandlers.conversations(new HttpRequest({ url: "http://localhost:7071/api/conversations", method: "GET", headers: authHeaders }));
    expect(listRes.status).toBe(200);
    expect(listRes.jsonBody).toMatchObject({ available: true, conversations: [{ id: "conv-12345678" }] });
    // The viewer ID is the same hashed user ID the store filters by, so the client can match it to a message's senderId.
    const listBody = listRes.jsonBody as { viewerId?: string };
    expect(listBody.viewerId).toMatch(/^[a-f0-9]{32}$/);
    expect(mockStore.listConversations).toHaveBeenCalledWith(listBody.viewerId);

    // List messages
    const msgRes = await cloudHandlers.conversationMessages(new HttpRequest({
      url: "http://localhost:7071/api/conversations/conv-12345678/messages?limit=20",
      method: "GET",
      headers: authHeaders,
      params: { id: "conv-12345678" }
    }));
    expect(msgRes.status).toBe(200);

    // Rename conversation
    const patchRes = await cloudHandlers.conversations(new HttpRequest({
      url: "http://localhost:7071/api/conversations/conv-12345678",
      method: "PATCH",
      headers: { ...authHeaders, "content-type": "application/json" },
      params: { id: "conv-12345678" },
      body: { string: JSON.stringify({ title: "Updated Title" }) }
    }));
    expect(patchRes.status).toBe(200);
    expect(patchRes.jsonBody).toMatchObject({ conversation: { title: "Updated Title" } });

    // Delete conversation
    const delRes = await cloudHandlers.conversations(new HttpRequest({
      url: "http://localhost:7071/api/conversations/conv-12345678",
      method: "DELETE",
      headers: authHeaders,
      params: { id: "conv-12345678" }
    }));
    expect(delRes.status).toBe(200);

    // Chat request persists user + assistant messages
    model.mockImplementation(async (_req, emit) => {
      emit({ type: "start", section: "combined" });
      emit({ type: "delta", section: "combined", text: "Grounded answer. [B1] [W1]" });
      emit({ type: "sources", section: "combined", sources: [
        { kind: "books", id: "B1", title: "Book" },
        { kind: "web", id: "W1", title: "Website", url: "https://education.example.org/topic" }
      ] });
      emit({ type: "section-done", section: "combined" });
      emit({ type: "done" });
    });
    const chatRes = await cloudHandlers.chat(request({
      question: "What causes headache?",
      includeWeb: true,
      answerFormat: "combined",
      conversationId: "conv-12345678",
      userMessageId: "user-msg-0001",
      messageId: "asst-msg-0001"
    }));
    await new HttpResponse(chatRes).text();
    expect(mockStore.appendMessage).toHaveBeenCalledTimes(2);
    const savedAnswer = vi.mocked(mockStore.appendMessage).mock.calls[1][2];
    expect(savedAnswer).toMatchObject({ status: "complete", sections: [{ kind: "combined", status: "complete", sources: [{ kind: "books" }, { kind: "web" }] }] });
    const savedMessages = vi.mocked(mockStore.appendMessage).mock.calls.map((call, index) => ({ ...call[2], seq: `0000000001000_000${index}_m`, createdAt: 1000 }));
    vi.mocked(mockStore.listMessages).mockResolvedValue({ messages: savedMessages, nextCursor: undefined });

    // Forbidden conversation ID returns 403
    vi.mocked(mockStore.ensureDirectConversation).mockRejectedValueOnce(new ForbiddenConversationError());
    const forbiddenRes = await cloudHandlers.chat(request({
      question: "Hijack attempt",
      conversationId: "conv-foreign1"
    }));
    expect(forbiddenRes.status).toBe(403);

    // Group room creation, invite, join, message mention detection, and @medeula ask lock
    const createRoomRes = await cloudHandlers.rooms(new HttpRequest({
      url: "http://localhost:7071/api/rooms",
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: { string: JSON.stringify({ title: "Cardiology Rounds" }) }
    }));
    expect(createRoomRes.status).toBe(201);

    const joinRes = await cloudHandlers.rooms(new HttpRequest({
      url: "http://localhost:7071/api/rooms/join",
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      params: { action: "join" },
      body: { string: JSON.stringify({ code: "invite-code-123456" }) }
    }));
    expect(joinRes.status).toBe(200);

    vi.mocked(mockStore.assertMember).mockResolvedValue({ ...sampleSummary, id: "room-12345678", type: "group" });
    const roomMsgRes = await cloudHandlers.roomMessages(new HttpRequest({
      url: "http://localhost:7071/api/rooms/room-12345678/messages",
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      params: { id: "room-12345678" },
      body: { string: JSON.stringify({ text: "@medeula summarize CPAP indications", includeWeb: true }) }
    }));
    expect(roomMsgRes.status).toBe(200);
    expect(roomMsgRes.jsonBody).toMatchObject({ shouldInvokeBot: true });

    const askRes = await cloudHandlers.roomAsk(new HttpRequest({
      url: "http://localhost:7071/api/rooms/room-12345678/ask",
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      params: { id: "room-12345678" },
      body: { string: JSON.stringify({ question: "@medeula summarize CPAP indications", includeWeb: true, answerFormat: "combined" }) }
    }));
    await new HttpResponse(askRes).text();
    expect(model.mock.calls.at(-1)?.[0]).toMatchObject({ answerFormat: "combined", includeWeb: true });
    expect(model.mock.calls.at(-1)?.[0].history).toContainEqual({ role: "assistant", content: "Grounded answer. [B1] [W1]", includeWeb: true });
    expect(mockStore.updateMessage).toHaveBeenCalledTimes(1);
    expect(mockStore.releaseBotLock).toHaveBeenCalledWith("room-12345678", "lock-1");

    vi.mocked(mockStore.tryAcquireBotLock).mockResolvedValueOnce(undefined);
    const busyAskRes = await cloudHandlers.roomAsk(new HttpRequest({
      url: "http://localhost:7071/api/rooms/room-12345678/ask",
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      params: { id: "room-12345678" },
      body: { string: JSON.stringify({ question: "@medeula another question", includeWeb: true }) }
    }));
    expect(busyAskRes.status).toBe(409);
  });
});
