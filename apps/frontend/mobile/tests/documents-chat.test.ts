import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApi } from "@pluto/shared/api";
import { CaseApiError } from "@pluto/shared/cases-api";
import type { CaseStatus } from "@pluto/shared/cases-contract";
import { activeConversation, activeDraft } from "../src/conversations/state";
import { createConversationStore } from "../src/conversations/store";
import { createDocumentChat, UploadUnanswered, type UploadRequest } from "../src/documents/document-chat";
import { pollMs, readingLimitMs } from "../src/documents/document-watch";
import { unsupportedFile, type PickedFile } from "../src/documents/file-rules";

const now = 1_800_000_000_000;
const person = { token: "token-1", email: "doc@example.com" };
const uuid = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const oldChat = uuid(900);
const pdf: PickedFile = { uri: "file:///cache/a.pdf", name: "a.pdf", size: 10, header: new TextEncoder().encode("%PDF-1.7") };

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>;
let routes: Record<string, Handler>;
let calls: string[];
let bodies: Record<string, unknown>;
let sent: { requestId: string; conversationId: string }[];
let ignoreAborts: boolean;
let status: CaseStatus;
let removed: string[];
let uploads: (UploadRequest & { finish: () => void; fail: (failure: Error) => void })[];
let cleared: number;
let started: string[];

const caseView = (id: string) => ({
  summary: { id, isOwner: true, status, createdAt: now, expiresAt: now + 30 * 86_400_000, fileCount: 0, groupIds: [], reviewShared: false, reportCount: 0, extractedTextOnly: true },
  files: [], ocr: [], revisions: [], reports: [], notes: [], question: "What is this?"
});
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const count = (route: string) => calls.filter((call) => call === route).length;
const never = () => new Promise<Response>(() => undefined);

function setUp(pick: () => Promise<PickedFile | null> = async () => pdf) {
  const saved = new Map<string, string>();
  const storage = { get: (key: string) => saved.get(key) ?? null, set: (key: string, value: string) => { saved.set(key, value); return true; }, remove: (key: string) => void saved.delete(key) };
  let next = 0;
  const store = createConversationStore({ storage, newId: () => uuid(500 + ++next), sessionId: () => "session-1", now: () => Date.now() });
  const documents = createDocumentChat({
    store, pick, newId: () => uuid(++next), now: () => Date.now(),
    upload: (request) => new Promise((resolve, reject) => {
      request.signal.addEventListener("abort", () => reject(new Error("aborted")));
      uploads.push({ ...request, finish: resolve, fail: reject });
    }),
    files: { remove: (uri) => void removed.push(uri), clear: () => { cleared += 1; } },
    onStarted: (id) => void started.push(id)
  });
  return { store, documents };
}

async function signedIn(pick?: () => Promise<PickedFile | null>) {
  const app = setUp(pick);
  app.store.setSession(person);
  app.documents.setToken(person.token);
  await settle();
  return app;
}

// Attaches a file in New case and asks about it. The first ID is the case, the second the chat.
async function asked() {
  const app = await signedIn();
  await app.documents.choose("files");
  app.store.setDraft("What is this?");
  void app.documents.send("What is this?");
  await settle();
  const caseId = uuid(1);
  return { ...app, caseId, chatId: uuid(2), get: `GET cases/${caseId}`, cancel: `POST cases/${caseId}/cancel` };
}

beforeEach(() => {
  vi.useFakeTimers({ now });
  calls = [];
  bodies = {};
  sent = [];
  ignoreAborts = false;
  removed = [];
  uploads = [];
  started = [];
  cleared = 0;
  status = "draft";
  routes = {
    "GET health": () => Response.json({ webAvailable: true }),
    "GET conversations": () => Response.json({ available: true, conversations: [], viewerId: "me" }),
    "GET cases/capabilities": () => Response.json({ enabled: true, reviewer: false, retentionDays: 30 }),
    "POST cases/chat": () => Response.json({ case: caseView(uuid(1)) }, { status: 201 }),
    [`GET cases/${uuid(1)}`]: () => Response.json({ case: caseView(uuid(1)) }),
    [`POST cases/${uuid(1)}/cancel`]: () => { status = "cancelled"; return Response.json({ case: caseView(uuid(1)) }); }
  };
  configureApi({
    baseUrl: "http://localhost:7071",
    fetch: (url, init) => new Promise((resolve, reject) => {
      const route = `${init?.method ?? "GET"} ${new URL(url).pathname.replace("/api/", "")}`;
      calls.push(route);
      if (typeof init?.body === "string") bodies[route] = JSON.parse(init.body);
      if (route === "POST cases/chat" && typeof init?.body === "string") sent.push(JSON.parse(init.body));
      init?.signal?.addEventListener("abort", () => { if (!ignoreAborts) reject(new Error("aborted")); });
      const handler = routes[route] ?? (() => Response.json({ error: "Not found." }, { status: 404 }));
      Promise.resolve().then(() => handler(init)).then(resolve, reject);
    })
  });
});

afterEach(() => {
  configureApi({});
  vi.useRealTimers();
});

describe("attaching", () => {
  it("is off until the server allows it, and says why", async () => {
    routes["GET cases/capabilities"] = () => Response.json({ enabled: false, reviewer: false, retentionDays: 30 });
    const { documents } = await signedIn();
    expect(documents.getState()).toMatchObject({ enabled: false, availability: "Document processing is currently paused." });
    routes["GET cases/capabilities"] = () => Response.json({ enabled: true, reviewer: false, retentionDays: 30 });
    documents.setPaused(true);
    documents.setPaused(false);
    await settle();
    expect(documents.getState()).toMatchObject({ enabled: true, availability: "" });
  });

  it("keeps the last chosen file and deletes the copy it replaces, or that is removed", async () => {
    const second = { ...pdf, uri: "file:///cache/b.pdf", name: "b.pdf" };
    const picks = [pdf, second];
    const { documents } = await signedIn(async () => picks.shift() ?? null);
    await documents.choose("files");
    await documents.choose("photos");
    expect(documents.getState().attachment).toEqual({ uri: second.uri, name: "b.pdf" });
    expect(removed).toEqual([pdf.uri]);
    await documents.choose("photos");
    expect(documents.getState().attachment?.name).toBe("b.pdf");
    documents.removeAttachment();
    expect(documents.getState().attachment).toBeNull();
    expect(removed).toEqual([pdf.uri, second.uri]);
  });

  it("refuses an unsupported file with the web's message and deletes it", async () => {
    const { store, documents } = await signedIn(async () => ({ ...pdf, header: new Uint8Array(8) }));
    await documents.choose("photos");
    expect(store.getState().error).toBe(unsupportedFile);
    expect(documents.getState().attachment).toBeNull();
    expect(removed).toEqual([pdf.uri]);
  });

  it("drops the file when another chat opens, also while the picker is open", async () => {
    let choose: (file: PickedFile) => void = () => undefined;
    const { store, documents } = await signedIn(() => new Promise((resolve) => { choose = resolve; }));
    store.upsertConversation({ id: oldChat, title: "Old", updatedAt: now, messages: [], type: "direct" }, true);
    const first = documents.choose("files");
    store.openConversation(oldChat);
    choose(pdf);
    await first;
    expect(documents.getState().attachment).toBeNull();
    const again = documents.choose("files");
    choose(pdf);
    await again;
    expect(documents.getState().attachment).not.toBeNull();
    store.newCase();
    expect(documents.getState().attachment).toBeNull();
    expect(removed).toEqual([pdf.uri, pdf.uri]);
  });

  it("takes over the question only while a file is attached, and never in a study group", async () => {
    const { store, documents } = await signedIn();
    expect(documents.accepts(store.getState())).toBe(false);
    await documents.choose("files");
    expect(documents.accepts(store.getState())).toBe(true);
    const group = { id: oldChat, title: "Group", updatedAt: now, messages: [], type: "group" as const };
    expect(documents.accepts({ ...store.getState(), conversations: [group], activeId: oldChat })).toBe(false);
  });
});

describe("asking about a document", () => {
  it("creates the case with consent, opens its chat, uploads the file and follows the answer", async () => {
    const { store, documents, caseId, chatId, get } = await asked();
    expect(bodies["POST cases/chat"]).toEqual({
      requestId: caseId, conversationId: chatId, question: "What is this?", processingConsent: true, lawfulUpload: true, includeWeb: true
    });
    expect(started).toEqual([chatId]);
    expect(activeDraft(store.getState())).toBe("");
    expect(store.getState()).toMatchObject({ activeId: chatId, busy: true });
    expect(activeConversation(store.getState())).toMatchObject({ title: "Document conversation", messages: [{ id: caseId, text: "Document question", caseReference: { id: caseId, extractedTextOnly: true } }] });
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toMatchObject({ uri: pdf.uri, token: person.token, url: `http://localhost:7071/api/cases/${caseId}/extract/${uuid(3)}` });

    documents.open(caseId);
    await settle();
    expect(documents.getState().statuses[caseId]).toMatchObject({ processing: true, reading: true });
    expect(removed).toEqual([]);

    status = "planning";
    uploads[0].finish();
    await settle();
    expect(removed).toEqual([pdf.uri]);
    expect(documents.getState().statuses[caseId]).toMatchObject({ processing: true, reading: false });
    const polls = count(get);
    await settle(pollMs * 3);
    expect(count(get)).toBe(polls + 3);
    expect(store.getState().busy).toBe(true);

    status = "complete";
    await settle(pollMs);
    expect(documents.getState().statuses[caseId]).toMatchObject({ processing: false });
    expect(store.getState().busy).toBe(false);
    const finished = count(get);
    await settle(60_000);
    expect(count(get)).toBe(finished);
  });

  it("adds to the open chat without starting another", async () => {
    const { store, documents } = await signedIn();
    store.upsertConversation({ id: oldChat, title: "Old", updatedAt: now, type: "direct", messages: [{ id: "m1", role: "user", text: "Hello", includeWeb: true, sections: [], status: "complete" }] }, true);
    store.openConversation(oldChat);
    await documents.choose("files");
    void documents.send("What is this?");
    await settle();
    expect(started).toEqual([]);
    expect(activeConversation(store.getState())).toMatchObject({ id: oldChat, title: "Old", messages: [{ id: "m1" }, { id: uuid(1) }] });
  });

  it("shows why the server refused the file", async () => {
    const { store, documents, caseId } = await asked();
    documents.open(caseId);
    status = "failed";
    uploads[0].fail(new CaseApiError("The document is unsupported.", 422));
    await settle();
    expect(store.getState()).toMatchObject({ busy: false, error: "The document is unsupported." });
    expect(documents.getState().statuses[caseId]?.view?.summary.status).toBe("failed");
    expect(removed).toEqual([pdf.uri]);
  });

  it("keeps waiting when the connection ends after the whole file was sent", async () => {
    const { store, documents, caseId } = await asked();
    documents.open(caseId);
    uploads[0].fail(new UploadUnanswered());
    await settle(pollMs);
    expect(store.getState()).toMatchObject({ busy: true, error: "" });
    expect(documents.getState().statuses[caseId]).toMatchObject({ reading: true });
    status = "complete";
    await settle(pollMs);
    expect(store.getState().busy).toBe(false);
  });

  it("stops waiting for a file the server never read", async () => {
    const { store, documents, caseId } = await asked();
    documents.open(caseId);
    uploads[0].fail(new UploadUnanswered());
    await settle(readingLimitMs + pollMs);
    expect(store.getState().busy).toBe(false);
    expect(documents.getState().statuses[caseId]).toMatchObject({ processing: false });
  });
});

describe("a document that could not be created", () => {
  const lost = () => { throw new Error("Could not reach Medeula."); };
  const requests = () => sent.map(({ requestId, conversationId }) => ({ requestId, conversationId }));

  async function refused(handler: Handler) {
    const app = await signedIn();
    await app.documents.choose("files");
    app.store.setDraft("What is this?");
    routes["POST cases/chat"] = handler;
    await app.documents.send("What is this?");
    return app;
  }

  it.each([400, 401, 409, 429, 503])("gives the question and the file back after a %i", async (code) => {
    const { store, documents } = await refused(() => Response.json({ error: "Refused." }, { status: code }));
    expect(store.getState()).toMatchObject({ busy: false, activeId: null, error: "Refused." });
    expect(activeDraft(store.getState())).toBe("What is this?");
    expect(documents.getState().attachment).toEqual({ uri: pdf.uri, name: pdf.name });
    expect(uploads).toEqual([]);
    expect(removed).toEqual([]);
    documents.removeAttachment();
    expect(removed).toEqual([pdf.uri]);
  });

  it("asks again with the same request after a lost connection, and with a new one after a refusal", async () => {
    const { store, documents } = await refused(lost);
    expect(activeDraft(store.getState())).toBe("What is this?");
    await documents.send("What is this?");
    expect(requests()[1]).toEqual(requests()[0]);
    routes["POST cases/chat"] = () => Response.json({ error: "Refused." }, { status: 409 });
    await documents.send("What is this?");
    expect(requests()[2]).toEqual(requests()[0]);
    await documents.send("What is this?");
    expect(requests()[3].requestId).not.toBe(requests()[0].requestId);
  });

  it("uses a new request when the question, the choice of sources or enough time has changed", async () => {
    const { store, documents } = await refused(lost);
    await documents.send("Something else?");
    store.setIncludeWeb(false);
    await documents.send("Something else?");
    await settle(10 * 60_000);
    await documents.send("Something else?");
    expect(new Set(requests().map((item) => item.requestId)).size).toBe(4);
  });

  it("does not add the message twice when the first attempt had reached the server", async () => {
    const { store, documents } = await refused(lost);
    const { requestId, conversationId } = requests()[0];
    store.upsertConversation({
      id: conversationId, type: "direct", title: "Document conversation", updatedAt: now,
      messages: [{ id: requestId, role: "user", text: "Document question", includeWeb: true, sections: [], status: "complete", caseReference: { id: requestId, extractedTextOnly: true } }]
    }, true);
    routes["POST cases/chat"] = () => Response.json({ case: caseView(requestId) }, { status: 201 });
    void documents.send("What is this?");
    await settle();
    expect(activeConversation(store.getState())?.messages.map((item) => item.id)).toEqual([requestId]);
    uploads[0].finish();
    await settle();
    expect(removed).toEqual([pdf.uri]);
  });

  it("keeps what was typed meanwhile", async () => {
    let refuse: (response: Response) => void = () => undefined;
    const { store, documents } = await signedIn();
    await documents.choose("files");
    routes["POST cases/chat"] = () => new Promise((resolve) => { refuse = resolve; });
    const sending = documents.send("What is this?");
    await settle();
    store.setDraft("Something new");
    refuse(Response.json({ error: "Refused." }, { status: 503 }));
    await sending;
    expect(activeDraft(store.getState())).toBe("Something new");
    expect(documents.getState().attachment?.uri).toBe(pdf.uri);
  });

  it("deletes the file when the chat was left meanwhile", async () => {
    let refuse: (response: Response) => void = () => undefined;
    const { store, documents } = await signedIn();
    store.upsertConversation({ id: oldChat, title: "Old", updatedAt: now, messages: [], type: "direct" }, true);
    store.openConversation(oldChat);
    await documents.choose("files");
    routes["POST cases/chat"] = () => new Promise((resolve) => { refuse = resolve; });
    const sending = documents.send("What is this?");
    await settle();
    store.dropConversation(oldChat);
    refuse(Response.json({ error: "Refused." }, { status: 503 }));
    await sending;
    expect(activeDraft(store.getState())).toBe("");
    expect(documents.getState().attachment).toBeNull();
    expect(removed).toEqual([pdf.uri]);
  });
});

describe("stopping", () => {
  it("before the case exists: sends nothing and shows no error", async () => {
    routes["POST cases/chat"] = never;
    routes[`POST cases/${uuid(1)}/cancel`] = () => Response.json({ error: "Not found." }, { status: 404 });
    const { store, cancel } = await asked();
    store.stop();
    await settle();
    expect(count(cancel)).toBe(1);
    expect(uploads).toEqual([]);
    expect(store.getState()).toMatchObject({ busy: false, activeId: null, error: "" });
    expect(removed).toEqual([pdf.uri]);
  });

  it("during the upload: ends the request, cancels on the server and deletes the file", async () => {
    const { store, documents, caseId, cancel } = await asked();
    documents.open(caseId);
    await settle();
    store.stop();
    store.stop();
    await settle();
    expect(uploads[0].signal.aborted).toBe(true);
    expect(count(cancel)).toBe(1);
    expect(store.getState()).toMatchObject({ busy: false, error: "" });
    expect(documents.getState().statuses[caseId]?.view?.summary.status).toBe("cancelled");
    expect(removed).toEqual([pdf.uri]);
  });

  it("while the answer is being written", async () => {
    const { store, documents, caseId, cancel } = await asked();
    documents.open(caseId);
    status = "research";
    uploads[0].finish();
    await settle(pollMs);
    store.stop();
    await settle();
    expect(count(cancel)).toBe(1);
    expect(store.getState().busy).toBe(false);
    expect(documents.getState().statuses[caseId]).toMatchObject({ processing: false });
  });

  it("keeps following the document when the server could not cancel it", async () => {
    const { store, documents, caseId, cancel } = await asked();
    documents.open(caseId);
    status = "research";
    uploads[0].finish();
    await settle();
    routes[cancel] = () => Response.json({ error: "Cancel failed." }, { status: 503 });
    store.stop();
    await settle();
    expect(store.getState()).toMatchObject({ busy: true, error: "Cancel failed." });
  });
});

describe("following a document", () => {
  it("picks up a document that is still being processed when its chat is opened again", async () => {
    const { store, documents } = await signedIn();
    status = "research";
    const close = documents.open(uuid(1));
    await settle();
    expect(store.getState().busy).toBe(true);
    close();
    expect(store.getState().busy).toBe(false);
    const polls = calls.length;
    await settle(pollMs * 3);
    expect(calls.length).toBe(polls);
  });

  it("checks a recent unfinished upload again without blocking the chat", async () => {
    const { store, documents } = await signedIn();
    documents.open(uuid(1));
    await settle();
    expect(store.getState().busy).toBe(false);
    status = "planning";
    await settle(pollMs);
    expect(store.getState().busy).toBe(true);
  });

  it("asks nothing in the background and asks at once on return", async () => {
    const { documents } = await signedIn();
    status = "research";
    documents.open(uuid(1));
    await settle();
    documents.setPaused(true);
    const before = calls.length;
    await settle(60_000);
    expect(calls.length).toBe(before);
    status = "complete";
    documents.setPaused(false);
    await settle();
    expect(documents.getState().statuses[uuid(1)]).toMatchObject({ processing: false });
  });

  it("forgives two lost requests, then offers a reload that works", async () => {
    const { store, documents } = await signedIn();
    status = "research";
    documents.open(uuid(1));
    await settle();
    const working = routes[`GET cases/${uuid(1)}`];
    routes[`GET cases/${uuid(1)}`] = () => { throw new Error("Could not reach Medeula."); };
    await settle(pollMs * 2);
    expect(documents.getState().statuses[uuid(1)]).toMatchObject({ processing: true });
    await settle(pollMs);
    expect(documents.getState().statuses[uuid(1)]).toEqual({ error: "Could not reach Medeula." });
    routes[`GET cases/${uuid(1)}`] = working;
    status = "complete";
    documents.reload(uuid(1));
    await settle();
    expect(documents.getState().statuses[uuid(1)]).toMatchObject({ processing: false });
    expect(store.getState().busy).toBe(false);
  });

  const refusal = (code: number) => () => Response.json({ error: "Unavailable." }, { status: code });
  const connectionLost = () => { throw new Error("Unavailable."); };

  it.each([["503", refusal(503)], ["401", refusal(401)], ["lost connection", connectionLost]])("lets the app go when checking ends with a %s, and takes it back when a new check finds work", async (_name, broken) => {
    const { store, documents } = await signedIn();
    const get = `GET cases/${uuid(1)}`;
    const working = routes[get];
    status = "research";
    documents.open(uuid(1));
    await settle();
    expect(store.getState().busy).toBe(true);
    routes[get] = broken;
    await settle(pollMs * 3);
    expect(documents.getState().statuses[uuid(1)]).toEqual({ error: "Unavailable." });
    expect(store.getState().busy).toBe(false);
    const checks = count(get);
    await settle(60_000);
    expect(count(get)).toBe(checks);

    routes[get] = working;
    documents.reload(uuid(1));
    await settle();
    expect(documents.getState().statuses[uuid(1)]).toMatchObject({ processing: true });
    expect(store.getState().busy).toBe(true);
    status = "complete";
    await settle(pollMs);
    expect(store.getState().busy).toBe(false);
  });

  it("keeps the app busy when a check fails while the file is still being sent", async () => {
    const { store, documents, caseId, get } = await asked();
    routes[get] = refusal(503);
    documents.open(caseId);
    await settle();
    expect(store.getState().busy).toBe(true);
    uploads[0].finish();
    await settle();
    expect(store.getState().busy).toBe(false);
  });

  it("removes the message of a document that no longer exists", async () => {
    const { store, documents, caseId, get } = await asked();
    documents.open(caseId);
    status = "complete";
    uploads[0].finish();
    await settle();
    routes[get] = () => Response.json({ error: "This case is unavailable." }, { status: 404 });
    documents.reload(caseId);
    await settle();
    expect(activeConversation(store.getState())?.messages).toEqual([]);
  });
});

describe("ending", () => {
  it("signing out stops the upload and the polling, deletes the files and leaves the server alone", async () => {
    const { store, documents, caseId, cancel } = await asked();
    documents.open(caseId);
    await settle();
    // The order in which the app clears them.
    store.reset();
    documents.reset();
    await settle(60_000);
    expect(uploads[0].signal.aborted).toBe(true);
    expect(count(cancel)).toBe(0);
    expect(cleared).toBe(1);
    expect(documents.getState()).toMatchObject({ attachment: null, enabled: false, statuses: {} });
    const after = calls.length;
    await settle(60_000);
    expect(calls.length).toBe(after);
    expect(store.getState()).toMatchObject({ busy: false, error: "" });
  });

  // The first person's requests ignore the abort and answer only after the second person has signed in.
  async function handOver(app: Awaited<ReturnType<typeof signedIn>>) {
    app.store.reset();
    app.documents.reset();
    app.store.setSession({ token: "token-b", email: "other@example.com" });
    app.documents.setToken("token-b");
    await settle();
    app.store.setDraft("Mine");
    const before = { chat: app.store.getState(), documents: app.documents.getState() };
    return () => {
      expect(app.documents.getState()).toEqual(before.documents);
      expect(app.store.getState()).toEqual(before.chat);
    };
  }

  it.each(["answers", "fails"])("shows the next person nothing when an old request %s late", async (ending) => {
    const steps = ["GET cases/capabilities", "POST cases/chat", `GET cases/${uuid(1)}`, `POST cases/${uuid(1)}/cancel`];
    for (const step of steps) {
      const app = await signedIn();
      await app.documents.choose("files");
      const real = routes[step];
      let end: () => void = () => undefined;
      ignoreAborts = true;
      routes[step] = (init) => new Promise((resolve, reject) => {
        end = () => (ending === "answers" ? resolve(real(init)) : reject(new Error("First person's error")));
      });
      status = "research";
      if (step.includes("capabilities")) app.documents.setToken("token-1b");
      else if (step.startsWith("POST cases/chat")) void app.documents.send("First person's question");
      else app.documents.open(uuid(1));
      await settle();
      if (step.endsWith("cancel")) app.store.stop();
      await settle();
      routes[step] = real;
      const unchanged = await handOver(app);
      end();
      await settle(10_000);
      unchanged();
      ignoreAborts = false;
    }
  });

  it("does not hand a file or a picker error to the next person", async () => {
    const endings: { resolve: (file: PickedFile) => void; reject: (failure: Error) => void }[] = [];
    const app = await signedIn(() => new Promise((resolve, reject) => { endings.push({ resolve, reject }); }));
    void app.documents.choose("files");
    void app.documents.choose("camera");
    const unchanged = await handOver(app);
    endings[0].resolve(pdf);
    endings[1].reject(new Error("First person's error"));
    await settle();
    unchanged();
    expect(removed).toEqual([pdf.uri]);
  });

  // iPhone names the copy after the original, so two people can get the same path.
  it("does not delete the next person's file when the first upload ends late", async () => {
    const app = await asked();
    app.store.reset();
    app.documents.reset();
    app.store.setSession({ token: "token-b", email: "other@example.com" });
    app.documents.setToken("token-b");
    await app.documents.choose("files");
    await settle();
    expect(app.documents.getState().attachment?.uri).toBe(pdf.uri);
    expect(removed).toEqual([]);
  });

  it("an expired session ends the work, and a renewed one keeps the attached file", async () => {
    const { store, documents } = await signedIn();
    await documents.choose("files");
    documents.setToken("token-2");
    await settle();
    expect(documents.getState()).toMatchObject({ enabled: true, attachment: { name: "a.pdf" } });
    status = "research";
    documents.open(uuid(1));
    await settle();
    documents.setToken(null);
    expect(store.getState().busy).toBe(false);
    expect(documents.getState().attachment).toBeNull();
  });

  it("deleting the chat during the upload cancels it", async () => {
    const { store, chatId, cancel } = await asked();
    store.dropConversation(chatId);
    await settle();
    expect(uploads[0].signal.aborted).toBe(true);
    expect(count(cancel)).toBe(1);
    expect(store.getState()).toMatchObject({ busy: false, activeId: null });
    expect(removed).toEqual([pdf.uri]);
  });
});

describe("a document in a chat that exists only on this phone", () => {
  const chatId = uuid(900);

  async function askedInLocalChat(imported: () => Response) {
    routes["POST conversations"] = imported;
    const app = await signedIn();
    app.store.upsertConversation({ id: chatId, title: "Local", updatedAt: now, messages: [{ id: "m1", role: "user", text: "Earlier", includeWeb: true, sections: [], status: "complete" }] });
    app.store.openConversation(chatId);
    await settle();
    await app.documents.choose("files");
    app.store.setDraft("What is this?");
    void app.documents.send("What is this?");
    await settle();
    return app;
  }

  it("copies the chat to the account first", async () => {
    const { store } = await askedInLocalChat(() => Response.json({ imported: 1 }));
    expect(calls.filter((call) => call.startsWith("POST"))).toEqual(["POST conversations", "POST cases/chat"]);
    expect(activeConversation(store.getState())?.messages.map(({ id }) => id)).toEqual(["m1", uuid(1)]);
  });

  it("sends nothing and gives everything back when the copy fails", async () => {
    const { store, documents } = await askedInLocalChat(() => Response.json({ error: "Down" }, { status: 503 }));
    expect(count("POST cases/chat")).toBe(0);
    expect(uploads).toEqual([]);
    expect(activeDraft(store.getState())).toBe("What is this?");
    expect(documents.getState().attachment?.uri).toBe(pdf.uri);
    expect(removed).toEqual([]);
    expect(store.getState()).toMatchObject({ busy: false, error: expect.stringContaining("your document was not sent") });
  });
});
