import { randomUUID } from "node:crypto";
import { describe, expect, it } from "bun:test";
import { ALLOWED_ORIGIN, API_URL, authHeaders, mintGoogleIdToken, whitePng } from "./helpers";

type CaseSummary = { id: string; status: string; groupIds: string[] };
type ErrorBody = { error: string; code?: string };
type CallOptions = {
  token?: string;
  method?: "GET" | "POST" | "PUT" | "DELETE";
  json?: unknown;
  bytes?: Uint8Array<ArrayBuffer>;
};

/** Sends a request to the case API. Without a token the request carries only the allowed Origin. */
function call(path: string, { token, method = "GET", json, bytes }: CallOptions = {}): Promise<Response> {
  const headers = token ? authHeaders(token, { json: json !== undefined }) : { Origin: ALLOWED_ORIGIN };
  return fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: bytes ?? (json !== undefined ? JSON.stringify(json) : undefined)
  });
}

function signIn(label: string): string {
  return mintGoogleIdToken({
    sub: `conf-case-${label}-${randomUUID()}`,
    email: `${label}@example.test`,
    name: `Dr. ${label}`
  });
}

async function readCaseSummary(response: Response): Promise<CaseSummary> {
  return ((await response.json()) as { case: { summary: CaseSummary } }).case.summary;
}

async function readError(response: Response): Promise<ErrorBody> {
  return (await response.json()) as ErrorBody;
}

async function createDraftCase(token: string): Promise<string> {
  const response = await call("/cases", {
    token,
    method: "POST",
    json: { requestId: randomUUID(), originalOcrConsent: true, lawfulUpload: true }
  });
  expect(response.status).toBe(201);
  return (await readCaseSummary(response)).id;
}

/** Creates a private 1:1 conversation through the import endpoint and returns its ID. */
async function createPrivateConversation(token: string): Promise<string> {
  const id = randomUUID();
  const response = await call("/conversations", {
    token,
    method: "POST",
    json: { conversations: [{ id, title: "Case discussion", updatedAt: Date.now(), messages: [] }] }
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ imported: 1 });
  return id;
}

async function caseReferenceIds(token: string, conversationId: string): Promise<Array<{ id: string; caseId: string }>> {
  const response = await call(`/conversations/${conversationId}/messages`, { token });
  expect(response.status).toBe(200);
  const { messages } = (await response.json()) as {
    messages: Array<{ id: string; caseReference?: { id: string } }>;
  };
  return messages
    .filter((m) => m.caseReference)
    .map((m) => ({ id: m.id, caseId: m.caseReference?.id ?? "" }));
}

describe("case workflow: document chats and conversation links", () => {
  it("creates a document chat with a linked case card, keeps no original file, and refuses group or malformed input", async () => {
    const owner = signIn("doc-owner");
    const stranger = signIn("doc-stranger");
    const conversationId = randomUUID();
    const requestId = randomUUID();
    const body = {
      requestId,
      conversationId,
      question: "Summarise the follow-up plan in the attached discharge note.",
      processingConsent: true,
      lawfulUpload: true,
      includeWeb: false
    };

    const malformed = await call("/cases/chat", { token: owner, method: "POST", json: { ...body, processingConsent: false } });
    expect(malformed.status).toBe(400);

    const groupScoped = await call(`/cases/chat?groupId=${randomUUID()}`, { token: owner, method: "POST", json: body });
    expect(groupScoped.status).toBe(403);
    expect((await readError(groupScoped)).code).toBe("document-scope");

    const created = await call("/cases/chat", { token: owner, method: "POST", json: body });
    expect(created.status).toBe(201);
    const documentCase = await readCaseSummary(created);
    expect(documentCase.status).toBe("draft");

    const links = await caseReferenceIds(owner, conversationId);
    expect(links.some((link) => link.id === requestId && link.caseId === documentCase.id)).toBe(true);

    // Document chats retain extracted text only: no file storage, no retained original, and no manual workflow.
    const upload = await call(`/cases/${documentCase.id}/files/${randomUUID()}`, { token: owner, method: "PUT", bytes: whitePng() });
    expect(upload.status).toBe(409);
    expect((await readError(upload)).code).toBe("document-no-file-storage");

    const fileRead = await call(`/cases/${documentCase.id}/files/${randomUUID()}`, { token: owner });
    expect(fileRead.status).toBe(404);
    expect((await readError(fileRead)).code).toBe("document-not-retained");

    const redaction = await call(`/cases/${documentCase.id}/redaction/${randomUUID()}`, { token: owner, method: "PUT", bytes: whitePng() });
    expect(redaction.status).toBe(409);
    expect((await readError(redaction)).code).toBe("case-state");

    const ocr = await call(`/cases/${documentCase.id}/ocr`, { token: owner, method: "POST", json: { requestId: randomUUID() } });
    expect(ocr.status).toBe(409);
    expect((await readError(ocr)).code).toBe("document-state");

    const confirm = await call(`/cases/${documentCase.id}/confirm`, {
      token: owner,
      method: "POST",
      json: { pages: [{ id: "page-1", text: "Follow-up in two weeks." }], checkedAllPages: true, requestId: randomUUID() }
    });
    expect(confirm.status).toBe(409);
    expect((await readError(confirm)).code).toBe("document-state");

    const analyze = await call(`/cases/${documentCase.id}/analyze`, {
      token: owner,
      method: "POST",
      json: { query: "follow-up plan timing", approved: true, question: "", requestId: randomUUID() }
    });
    expect(analyze.status).toBe(409);
    expect((await readError(analyze)).code).toBe("document-state");

    const extractByStranger = await call(`/cases/${documentCase.id}/extract/${randomUUID()}`, { token: stranger, method: "PUT", bytes: whitePng() });
    expect(extractByStranger.status).toBe(403);
    expect((await readError(extractByStranger)).code).toBe("case-owner");
  });

  it("links a standard case card into a private conversation, refuses foreign links, and cancels", async () => {
    const owner = signIn("link-owner");
    const stranger = signIn("link-stranger");
    const caseId = await createDraftCase(owner);
    const conversationId = await createPrivateConversation(owner);
    const requestId = randomUUID();

    const foreignLink = await call(`/cases/${caseId}/reference`, {
      token: stranger,
      method: "POST",
      json: { conversationId, requestId: randomUUID() }
    });
    expect(foreignLink.status).toBe(403);
    expect((await readError(foreignLink)).code).toBe("case-owner");

    const unknownConversation = await call(`/cases/${caseId}/reference`, {
      token: owner,
      method: "POST",
      json: { conversationId: randomUUID(), requestId: randomUUID() }
    });
    expect(unknownConversation.status).toBe(403);
    expect((await readError(unknownConversation)).code).toBe("case-reference-room");

    const linked = await call(`/cases/${caseId}/reference`, {
      token: owner,
      method: "POST",
      json: { conversationId, requestId }
    });
    expect(linked.status).toBe(200);
    const links = await caseReferenceIds(owner, conversationId);
    expect(links.some((link) => link.id === requestId && link.caseId === caseId)).toBe(true);

    const cancelled = await call(`/cases/${caseId}/cancel`, { token: owner, method: "POST" });
    expect(cancelled.status).toBe(200);
    expect((await readCaseSummary(cancelled)).status).toBe("cancelled");

    const anonymous = await call(`/cases/${caseId}/cancel`, { method: "POST" });
    expect(anonymous.status).toBe(401);
  });
});

describe("case workflow: sharing, review, and draft-state rules", () => {
  it("shares only with groups the owner has joined and keeps developer review disabled", async () => {
    const owner = signIn("share-owner");
    const caseId = await createDraftCase(owner);

    const room = await call("/rooms", { token: owner, method: "POST", json: { title: "Case study group" } });
    expect(room.status).toBe(201);
    const groupId = ((await room.json()) as { conversation: { id: string } }).conversation.id;

    // A draft has no reviewed report, so it cannot be shared even with a group the owner joined.
    const early = await call(`/cases/${caseId}/share`, {
      token: owner,
      method: "POST",
      json: { scope: "group", groupId, enabled: true, futureMembersAcknowledged: true }
    });
    expect(early.status).toBe(409);
    expect((await readError(early)).code).toBe("share-report");

    const outsider = await call(`/cases/${caseId}/share`, {
      token: owner,
      method: "POST",
      json: { scope: "group", groupId: randomUUID(), enabled: true, futureMembersAcknowledged: true }
    });
    expect(outsider.status).toBe(403);
    expect((await readError(outsider)).code).toBe("group-access");

    // Turning off a grant that was never made changes nothing.
    const revoked = await call(`/cases/${caseId}/share`, {
      token: owner,
      method: "POST",
      json: { scope: "group", groupId, enabled: false, futureMembersAcknowledged: true }
    });
    expect(revoked.status).toBe(200);
    expect((await readCaseSummary(revoked)).groupIds).toEqual([]);

    // Developer review is disabled in this environment, so enabling it is refused.
    const review = await call(`/cases/${caseId}/share`, {
      token: owner,
      method: "POST",
      json: { scope: "review", enabled: true, deidentified: true }
    });
    expect(review.status).toBe(503);
    expect((await readError(review)).code).toBe("review-paused");
  });

  it("applies owner and draft-state rules to uploads, OCR, confirmation, analysis, and review notes", async () => {
    const owner = signIn("draft-owner");
    const stranger = signIn("draft-stranger");
    const caseId = await createDraftCase(owner);
    const fileId = randomUUID();

    // A new case requires redaction before any source is saved, so a valid photo is refused until it has been reviewed.
    const premature = await call(`/cases/${caseId}/files/${fileId}`, { token: owner, method: "PUT", bytes: whitePng() });
    expect(premature.status).toBe(422);
    expect((await readError(premature)).code).toBe("redaction-required");

    const strangerUpload = await call(`/cases/${caseId}/files/${fileId}`, { token: stranger, method: "PUT", bytes: whitePng() });
    expect(strangerUpload.status).toBe(403);
    expect((await readError(strangerUpload)).code).toBe("case-owner");

    const strangerRedaction = await call(`/cases/${caseId}/redaction/${fileId}`, { token: stranger, method: "PUT", bytes: whitePng() });
    expect(strangerRedaction.status).toBe(403);

    // Nothing is saved yet, so the source cannot be read back.
    const unsaved = await call(`/cases/${caseId}/files/${fileId}`, { token: owner });
    expect(unsaved.status).toBe(404);
    expect((await readError(unsaved)).code).toBe("file-unavailable");

    const strangerRead = await call(`/cases/${caseId}/files/${fileId}`, { token: stranger });
    expect(strangerRead.status).toBe(403);

    // Document extraction applies only to automatic document chats.
    const extract = await call(`/cases/${caseId}/extract/${fileId}`, { token: owner, method: "PUT", bytes: whitePng() });
    expect(extract.status).toBe(409);
    expect((await readError(extract)).code).toBe("document-state");

    // OCR needs at least one saved source file.
    const emptyOcr = await call(`/cases/${caseId}/ocr`, { token: owner, method: "POST", json: { requestId: randomUUID() } });
    expect(emptyOcr.status).toBe(422);
    expect((await readError(emptyOcr)).code).toBe("file-limits");

    const strangerOcr = await call(`/cases/${caseId}/ocr`, { token: stranger, method: "POST", json: { requestId: randomUUID() } });
    expect(strangerOcr.status).toBe(403);

    // Confirmation and analysis both need completed OCR first.
    const confirm = await call(`/cases/${caseId}/confirm`, {
      token: owner,
      method: "POST",
      json: { pages: [{ id: "page-1", text: "Confirmed text" }], checkedAllPages: true, requestId: randomUUID() }
    });
    expect(confirm.status).toBe(409);
    expect((await readError(confirm)).code).toBe("case-state");

    const strangerConfirm = await call(`/cases/${caseId}/confirm`, {
      token: stranger,
      method: "POST",
      json: { pages: [{ id: "page-1", text: "Confirmed text" }], checkedAllPages: true, requestId: randomUUID() }
    });
    expect(strangerConfirm.status).toBe(403);

    const analyze = await call(`/cases/${caseId}/analyze`, {
      token: owner,
      method: "POST",
      json: { query: "community acquired pneumonia", approved: true, question: "", requestId: randomUUID() }
    });
    expect(analyze.status).toBe(409);
    expect((await readError(analyze)).code).toBe("case-state");

    const strangerAnalyze = await call(`/cases/${caseId}/analyze`, {
      token: stranger,
      method: "POST",
      json: { query: "community acquired pneumonia", approved: true, question: "", requestId: randomUUID() }
    });
    expect(strangerAnalyze.status).toBe(403);

    // Review notes are reserved for server-authorised reviewers of a shared report.
    const note = await call(`/cases/${caseId}/notes`, {
      token: owner,
      method: "POST",
      json: { reportId: randomUUID(), label: "useful", note: "Summary matches the source." }
    });
    expect(note.status).toBe(403);
    expect((await readError(note)).code).toBe("review-access");

    const invalidNote = await call(`/cases/${caseId}/notes`, {
      token: owner,
      method: "POST",
      json: { reportId: randomUUID(), label: "not-a-label", note: "x" }
    });
    expect(invalidNote.status).toBe(400);
  });
});
