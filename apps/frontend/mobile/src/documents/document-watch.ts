import { CaseApiError } from "@pluto/shared/cases-api";
import type { CaseView } from "@pluto/shared/cases-contract";

// What a document's message shows. `reading` is the first part of `processing`, before sources are searched.
export type DocumentStatus = { view: CaseView; processing: boolean; reading: boolean; error?: undefined } | { error: string; view?: undefined };

type WatchOptions = {
  read: (caseId: string, signal: AbortSignal) => Promise<CaseView>;
  onStatus: (caseId: string, status: DocumentStatus | undefined) => void;
  onProcessing: (caseId: string, processing: boolean) => void;
  onDeleted: (caseId: string) => void;
  now?: () => number;
};
type Entry = { id: string; users: number; misses: number; timer?: ReturnType<typeof setTimeout>; request?: AbortController };

export const pollMs = 2000;
// The server gives reading a document 180 seconds. Until then an unfinished upload may still turn into an answer.
export const readingLimitMs = 200_000;
const missesAllowed = 3;
const longestWaitMs = 60 * 60 * 1000;
const activeStatuses = new Set(["ocr", "planning", "research", "synthesis"]);

// Data that does not match the contract also throws, with a message meant for developers.
export function readableFailure(failure: unknown, fallback: string): string {
  return failure instanceof Error && failure.message && !["ZodError", "SyntaxError"].includes(failure.name) ? failure.message : fallback;
}

// Keeps the status of every document on screen up to date: every two seconds while one is being processed, then once
// more when it expires.
export function createDocumentWatch({ read, onStatus, onProcessing, onDeleted, now = Date.now }: WatchOptions) {
  const entries = new Map<string, Entry>();
  // Null while the upload request is running. A time when the connection was lost after the whole file was sent: the
  // server may still be reading it, so it counts as uploading until then.
  const uploads = new Map<string, number | null>();
  let paused = false;

  function halt(entry: Entry): void {
    clearTimeout(entry.timer);
    entry.request?.abort();
    entry.request = undefined;
  }

  function loadIn(entry: Entry, delay: number): void {
    entry.timer = setTimeout(() => void load(entry), delay);
  }

  async function load(entry: Entry): Promise<void> {
    halt(entry);
    if (paused) return;
    const request = new AbortController();
    entry.request = request;
    try {
      const view = await read(entry.id, request.signal);
      if (entry.request === request) show(entry, view);
    } catch (failure) {
      if (entry.request === request) fail(entry, failure);
    }
  }

  function show(entry: Entry, view: CaseView): void {
    entry.request = undefined;
    entry.misses = 0;
    const { status, createdAt, expiresAt, extractedTextOnly } = view.summary;
    const until = uploads.get(entry.id);
    if (typeof until === "number" && (status !== "draft" || now() >= until)) uploads.delete(entry.id);
    const uploading = uploads.has(entry.id);
    const processing = extractedTextOnly === true && (uploading || activeStatuses.has(status));
    onStatus(entry.id, { view, processing, reading: uploading || status === "ocr" });
    onProcessing(entry.id, processing);
    // After a restart the app cannot know whether the server is still reading a recent upload.
    const undecided = status === "draft" && now() - createdAt < readingLimitMs;
    loadIn(entry, processing || undecided ? pollMs : Math.max(1000, Math.min(expiresAt - now(), longestWaitMs)));
  }

  function fail(entry: Entry, failure: unknown): void {
    entry.request = undefined;
    const answered = failure instanceof CaseApiError;
    if (!answered && ++entry.misses < missesAllowed) return loadIn(entry, pollMs);
    entry.misses = 0;
    onStatus(entry.id, { error: readableFailure(failure, "The document answer could not be loaded.") });
    // Checking has ended, so the app must not stay busy waiting for it. Only a running upload still holds it.
    onProcessing(entry.id, uploads.get(entry.id) === null);
    if (answered && failure.status === 404) onDeleted(entry.id);
  }

  function refresh(caseId: string): void {
    const entry = entries.get(caseId);
    if (entry) void load(entry);
  }

  return {
    refresh,
    // Call when a document's message appears, and the returned function when it goes away.
    open(caseId: string): () => void {
      const entry = entries.get(caseId) ?? { id: caseId, users: 0, misses: 0 };
      entries.set(caseId, entry);
      if (++entry.users === 1) void load(entry);
      let open = true;
      return () => {
        if (!open) return;
        open = false;
        if (--entry.users > 0 || entries.get(caseId) !== entry) return;
        halt(entry);
        entries.delete(caseId);
        onStatus(caseId, undefined);
        onProcessing(caseId, uploads.get(caseId) === null);
      };
    },
    startUpload(caseId: string): void {
      uploads.set(caseId, null);
      refresh(caseId);
    },
    // `unanswered` means the whole file was sent but no reply came.
    endUpload(caseId: string, unanswered = false): void {
      if (unanswered) uploads.set(caseId, now() + readingLimitMs);
      else uploads.delete(caseId);
      if (entries.has(caseId)) refresh(caseId);
      else onProcessing(caseId, false);
    },
    // Phones cut connections in the background, so nothing is asked there and everything is asked again on return.
    setPaused(next: boolean): void {
      if (paused === next) return;
      paused = next;
      entries.forEach((entry) => (paused ? halt(entry) : void load(entry)));
    },
    reset(): void {
      entries.forEach(halt);
      entries.clear();
      uploads.clear();
    }
  };
}
