import { CaseApiError, caseApiPath, caseCapabilities, mutateCase, readCase } from "@pluto/shared/cases-api";
import type { Message } from "@pluto/shared/history";
import { activeConversation, activeDraft, fullChatLength, type ConversationState } from "../conversations/state";
import type { ConversationStore } from "../conversations/store";
import { createDocumentWatch, readableFailure, type DocumentStatus } from "./document-watch";
import { isSupportedFile, unsupportedFile, type PickedFile } from "./file-rules";

export type PickSource = "photos" | "camera" | "files";
export type UploadRequest = { url: string; token: string; uri: string; signal: AbortSignal };
// The whole file was sent, but the connection ended before the server replied.
export class UploadUnanswered extends Error {}

type Attachment = { uri: string; name: string };
export type DocumentState = {
  attachment: Attachment | null;
  enabled: boolean;
  // Why Attach is off. Empty while it is on.
  availability: string;
  statuses: Record<string, DocumentStatus | undefined>;
};

type Options = {
  store: ConversationStore;
  newId: () => string;
  // Resolves to null when the person closes the picker.
  pick: (source: PickSource) => Promise<PickedFile | null>;
  // Sends the file as it is. Rejects with CaseApiError when the server refuses it.
  upload: (request: UploadRequest) => Promise<void>;
  files: { remove: (uri: string) => void; clear: () => void };
  // New case is about to get this ID.
  onStarted: (conversationId: string) => void;
  now?: () => number;
};
// A request whose result is unknown, because the connection was lost or the server failed on the way.
type Unconfirmed = { caseId: string; conversationId: string; question: string; includeWeb: boolean; at: number };
type Run = { caseId: string; conversationId: string; controller: AbortController; created: boolean };

const text = {
  checking: "Checking document processing availability.",
  paused: "Document processing is currently paused.",
  unchecked: "Document upload availability could not be checked.",
  unavailable: "Attach a document in New case while document processing is available.",
  full: "This chat has reached the demo limit. Start a new chat to continue.",
  notStarted: "Document processing could not start. Reload the saved status before authorizing a new attempt.",
  notCopied: "This chat could not be copied to your account, so your document was not sent. Please retry.",
  notCancelled: "The server could not confirm document cancellation. Check its saved status.",
  notOpened: "The file could not be opened. Please try again."
};
// The server recognises a repeated request and returns the same case. It recognises the chat message for five minutes.
const repeatableMs = 4 * 60_000;
const initialState: DocumentState = { attachment: null, enabled: false, availability: text.checking, statuses: {} };

// Attaching one document, asking about it, following its answer and stopping it. The web's sendDocument, stopResponse
// and DocumentMessage do the same.
export function createDocumentChat({ store, newId, pick, upload, files, onStarted, now = Date.now }: Options) {
  let state = initialState;
  let token: string | null = null;
  let run: Run | null = null;
  let unconfirmed: Unconfirmed | null = null;
  let capabilities: AbortController | null = null;
  // Goes up when the session ends, so work that is still finishing cannot touch the next person's session.
  let session = 0;
  const listeners = new Set<() => void>();
  // Ends the busy state of each document that is being processed.
  const working = new Map<string, () => void>();
  const stopping = new Set<string>();

  function set(patch: Partial<DocumentState>): void {
    state = { ...state, ...patch };
    listeners.forEach((notify) => notify());
  }

  const watch = createDocumentWatch({
    now,
    read: (caseId, signal) => (token ? readCase(token, caseId, {}, signal) : Promise.reject(new Error(text.unavailable))),
    onStatus: (caseId, status) => set({ statuses: { ...state.statuses, [caseId]: status } }),
    onProcessing: setProcessing,
    onDeleted: (caseId) => store.forgetDeletedCases([caseId])
  });

  function setProcessing(caseId: string, processing: boolean): void {
    if (!processing) {
      const end = working.get(caseId);
      working.delete(caseId);
      end?.();
    } else if (!working.has(caseId)) {
      working.set(caseId, store.beginWork(caseId, () => requestStop(caseId)));
    }
  }

  async function checkAvailability(): Promise<void> {
    if (!token) return;
    capabilities?.abort();
    const request = new AbortController();
    capabilities = request;
    try {
      const { enabled } = await caseCapabilities(token, request.signal);
      if (capabilities === request) set({ enabled, availability: enabled ? "" : text.paused });
    } catch (failure) {
      if (capabilities === request) set({ enabled: false, availability: readableFailure(failure, text.unchecked) });
    }
  }

  function removeAttachment(): void {
    if (!state.attachment) return;
    files.remove(state.attachment.uri);
    set({ attachment: null });
  }

  async function choose(source: PickSource): Promise<void> {
    const chatId = store.getState().activeId;
    const startedIn = session;
    let file: PickedFile | null;
    try {
      file = await pick(source);
    } catch (failure) {
      if (startedIn === session) store.setError(readableFailure(failure, text.notOpened));
      return;
    }
    if (!file) return;
    if (startedIn !== session || store.getState().activeId !== chatId || store.getState().busy) return files.remove(file.uri);
    removeAttachment();
    if (!isSupportedFile(file)) {
      files.remove(file.uri);
      return store.setError(unsupportedFile);
    }
    store.setError("");
    set({ attachment: { uri: file.uri, name: file.name } });
  }

  async function send(question: string): Promise<void> {
    const { attachment } = state;
    const chat = store.getState();
    const current = activeConversation(chat);
    if (chat.busy) return;
    if (!attachment || !token || !state.enabled || !chat.cloudAvailable || current?.type === "group") return store.setError(text.unavailable);
    if ((current?.messages.length ?? 0) >= fullChatLength) return store.setError(text.full);

    const sender = token;
    const includeWeb = chat.includeWeb && chat.webAvailable;
    const startedIn = session;
    // Asking the same thing again repeats the unconfirmed request, so the server cannot end up with two cases.
    const repeated = unconfirmed?.question === question && unconfirmed.includeWeb === includeWeb && now() - unconfirmed.at < repeatableMs ? unconfirmed : null;
    const request = repeated ?? { caseId: newId(), conversationId: chat.activeId ?? newId(), question, includeWeb, at: now() };
    const { caseId, conversationId } = request;
    const work: Run = { caseId, conversationId, controller: new AbortController(), created: false };
    const { signal } = work.controller;
    unconfirmed = null;
    let keepFile = false;
    let asked = false;
    run = work;
    setProcessing(caseId, true);
    store.setError("");
    store.setDraft("");
    set({ attachment: null });
    try {
      // Otherwise the server would start this chat with the document, and its earlier messages would be lost.
      const copied = await store.copyToAccount(conversationId);
      if (signal.aborted) return;
      if (!copied) throw new Error(text.notCopied);
      asked = true;
      // As on the web, sending a question with a document attached is the consent to process it.
      await mutateCase(sender, "chat", "", { requestId: caseId, conversationId, question, processingConsent: true, lawfulUpload: true, includeWeb }, signal);
      if (signal.aborted) return;
      work.created = true;
      addMessage(work, includeWeb);
      watch.startUpload(caseId);
      await upload({ url: caseApiPath(caseId, `extract/${newId()}`), token: sender, uri: attachment.uri, signal });
      if (!signal.aborted) watch.endUpload(caseId);
    } catch (failure) {
      // `stop` and `reset` finish the work they interrupt.
      if (signal.aborted) return;
      if (!work.created) {
        // Below 500 the server refused the request. Anything else may have created the case.
        if (asked && !(failure instanceof CaseApiError && failure.status < 500)) unconfirmed = request;
        keepFile = giveBack(attachment, question, chat.activeId);
      }
      const unanswered = failure instanceof UploadUnanswered;
      if (!unanswered) store.setError(readableFailure(failure, text.notStarted));
      watch.endUpload(caseId, unanswered);
    } finally {
      // Signing out has already deleted every file, and the next person's file can have the same path.
      if (!keepFile && startedIn === session) files.remove(attachment.uri);
      if (run === work) run = null;
    }
  }

  // Returns false when the chat was left meanwhile. The file is then no longer wanted.
  function giveBack(attachment: Attachment, question: string, chatId: string | null): boolean {
    const chat = store.getState();
    if (chat.activeId !== chatId) return false;
    if (!activeDraft(chat)) store.setDraft(question);
    set({ attachment });
    return true;
  }

  // The question itself stays on the server. The chat keeps only a neutral message that points to the document.
  function addMessage({ caseId, conversationId }: Run, includeWeb: boolean): void {
    const chat = store.getState();
    const existing = chat.conversations.find((item) => item.id === conversationId);
    const message: Message = {
      id: caseId, role: "user", text: "Document question", includeWeb, sections: [], status: "complete", caseReference: { id: caseId, extractedTextOnly: true }
    };
    // A repeated request may find the message already loaded from the server.
    const earlier = (existing?.messages ?? []).filter((item) => item.id !== caseId);
    const isNew = chat.activeId === null;
    if (isNew) onStarted(conversationId);
    store.upsertConversation({
      ...existing, id: conversationId, type: "direct", title: existing?.title ?? "Document conversation", updatedAt: now(), messages: [...earlier, message]
    }, chat.messagesStatus === "ready");
    if (isNew) {
      // The store opens no chat while it is busy.
      setProcessing(caseId, false);
      store.openConversation(conversationId);
      setProcessing(caseId, true);
    }
    store.showEnd();
  }

  // Signing out also stops all work, but there the server should finish the answer. `reset` runs in the same turn, so
  // waiting for the end of the turn tells the two apart.
  function requestStop(caseId: string): void {
    const startedIn = session;
    queueMicrotask(() => { if (startedIn === session) void stop(caseId); });
  }

  async function stop(caseId: string): Promise<void> {
    if (!token || stopping.has(caseId)) return;
    const startedIn = session;
    const interrupted = run?.caseId === caseId ? run : null;
    stopping.add(caseId);
    interrupted?.controller.abort();
    store.setError("");
    let problem = "";
    try {
      await mutateCase(token, caseId, "cancel", {});
    } catch (failure) {
      // Stopped before the server had created anything.
      const nothingToCancel = interrupted?.created === false && failure instanceof CaseApiError && failure.status === 404;
      if (!nothingToCancel) problem = readableFailure(failure, text.notCancelled);
    }
    if (startedIn !== session) return;
    stopping.delete(caseId);
    setProcessing(caseId, false);
    watch.endUpload(caseId);
    if (problem) store.setError(problem);
  }

  function reset(): void {
    session += 1;
    run?.controller.abort();
    run = null;
    unconfirmed = null;
    capabilities?.abort();
    capabilities = null;
    token = null;
    watch.reset();
    const ends = [...working.values()];
    working.clear();
    stopping.clear();
    ends.forEach((end) => end());
    files.clear();
    set(initialState);
  }

  // The document belongs to the chat it was attached in.
  let openChat = store.getState().activeId;
  store.subscribe(() => {
    const { activeId } = store.getState();
    if (activeId === openChat) return;
    openChat = activeId;
    unconfirmed = null;
    removeAttachment();
  });
  store.onRemoved((conversationId) => {
    if (run?.conversationId === conversationId) requestStop(run.caseId);
  });

  return {
    getState: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    // Call with the token after sign-in and after each renewal, and with null when the session ends.
    setToken(next: string | null): void {
      if (next === token) return;
      if (!next) return reset();
      token = next;
      void checkAvailability();
    },
    setPaused(paused: boolean): void {
      watch.setPaused(paused);
      if (!paused && !state.enabled) void checkAvailability();
    },
    accepts: (chat: ConversationState) => state.attachment !== null && activeConversation(chat)?.type !== "group",
    choose, removeAttachment, send, reset, open: watch.open, reload: watch.refresh
  };
}
