import { apiFetch, apiUrl } from "@pluto/shared/api";
import { deleteCloudConversation, fetchCloudConversations, fetchConversationMessages, importLocalConversations, isRoomRevoked, renameCloudConversation, toLocalMessage } from "@pluto/shared/chats-api";
import type { FeedbackReason, FeedbackValue } from "@pluto/shared/contract";
import { cleanConversationTitle, maxConversationTitleLength, requestHistory, type Conversation, type Message } from "@pluto/shared/history";
import { applyEvent } from "@pluto/shared/messages";
import { readChatStream } from "@pluto/shared/stream";
import { createConversationCache, type KeyValueStore } from "./cache";
import { createEventBatcher } from "./event-batcher";
import {
  activeConversation, activeDraft, appendToDraft, cutText, fromSummary, fullChatLength, initialState, lastWebChoice, maxQuestionLength, mergeCloudList,
  mergeServerMessages, newCaseKey, newestFirst, notLoaded, settleAnswer, type ConversationState
} from "./state";

export type ChatSession = { token: string; email: string };
export type AnswerOutcome = "complete" | "stopped" | "unauthorized" | "failed";
export type AnswerRequest = {
  conversationId: string;
  // The loading message the answer is written into. Add it to the chat first.
  messageId: string;
  request: (signal: AbortSignal) => Promise<Response>;
};
type StoreOptions = { storage: KeyValueStore; newId: () => string; sessionId: () => string; now?: () => number };
type Listener = () => void;

const activeKey = "active-chat";
const viewerKey = "viewer-id";
const saveDelayMs = 400;
const maxParallelRequests = 5;
// The server cuts the title of a new chat at the same length.
const newTitleLength = 60;
// The server lists 50 chats at a time, so clearing history repeats until its list is empty.
const maxClearRounds = 50;
const text = {
  stopped: "Response stopped on this phone. The server may continue processing until its deadline.",
  failed: "The answer could not be completed. Please retry.",
  full: "This chat has reached the demo limit. Start a new chat to continue.",
  signIn: "Sign in with Google to ask a question.",
  feedback: "Could not save feedback.",
  rename: "Could not rename this chat. Please retry.",
  remove: "Could not delete this chat. Please retry.",
  clear: "Some chats could not be deleted. Check your connection and try again.",
  import: "Could not sync local chats to cloud. Please retry.",
  notSent: "This chat could not be copied to your account, so your question was not sent. Please retry.",
  notFound: "This chat could not be found in your account.",
  roomEnded: "You no longer have access to this study group.",
  unreadable: "Saved chats could not be loaded. You can continue, or clear this phone's saved chats.",
  unsaved: "This phone couldn't save your chats. Your current answer still works, but history may not survive a restart."
};

// Broken server data also throws, with a message meant for developers.
function readableFailure(failure: unknown, fallback: string): string {
  return failure instanceof Error && failure.message && !["ZodError", "SyntaxError"].includes(failure.name) ? failure.message : fallback;
}

async function forEachLimited<T>(items: T[], task: (item: T) => Promise<void>): Promise<void> {
  const queue = items.values();
  await Promise.all(Array.from({ length: maxParallelRequests }, async () => {
    for (const item of queue) await task(item);
  }));
}

export type ConversationStore = ReturnType<typeof createConversationStore>;

export function createConversationStore({ storage, newId, sessionId, now = Date.now }: StoreOptions) {
  let state = initialState;
  let session: ChatSession | null = null;
  let owner: string | null = null;
  let writable = true;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let connectionError = "";
  // The first list from the server may open the newest chat, until the person has chosen something.
  let chosen = false;
  // A link can ask for a chat before anyone is signed in.
  let requested: string | null = null;
  // Goes up on reset. Work that began before belongs to the previous person, so it checks this after every wait.
  let era = 0;
  // The person has set "Only books" in the open chat since its last question.
  let webChosen = false;
  let syncRun = 0;
  let listing = false;
  let loading: { id: string; controller: AbortController } | null = null;
  const cache = createConversationCache(storage);
  const listeners = new Set<Listener>();
  const work = new Map<string, () => void>();
  // Chats whose messages match the server, or were sent through it.
  const loaded = new Set<string>();
  // Chats known to exist on the server.
  let stored = new Set<string>();
  // The time of each chat's last change in the server's latest list.
  const listedAt = new Map<string, number>();
  const deletedCases = new Set<string>();
  // Changes the server has not confirmed yet. A list that arrives meanwhile may not contain them.
  const deleting = new Set<string>();
  const renaming = new Map<string, string>();
  const startedListeners = new Set<(id: string) => void>();
  const removedListeners = new Set<(id: string) => void>();

  function set(patch: Partial<ConversationState>): void {
    const previous = state;
    state = { ...state, ...patch };
    if (state.ready && (state.conversations !== previous.conversations || state.activeId !== previous.activeId)) saveSoon();
    listeners.forEach((notify) => notify());
  }

  function saveSoon(): void {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { if (!state.busy) saveNow(); }, saveDelayMs);
  }

  function saveNow(): void {
    clearTimeout(saveTimer);
    if (!owner || !state.ready || !writable) return;
    if (state.activeId) storage.set(activeKey, state.activeId);
    else storage.remove(activeKey);
    if (!cache.save(state.conversations)) set({ storageError: text.unsaved });
  }

  const find = (id: string | null) => state.conversations.find((item) => item.id === id);
  const updateConversation = (id: string, update: (item: Conversation) => Conversation) =>
    set({ conversations: state.conversations.map((item) => (item.id === id ? update(item) : item)) });
  const updateMessages = (id: string, update: (messages: Message[]) => Message[]) =>
    updateConversation(id, (item) => {
      const messages = update(item.messages);
      return messages === item.messages ? item : { ...item, messages };
    });
  const updateMessage = (id: string, messageId: string, update: (message: Message) => Message) =>
    updateMessages(id, (messages) => messages.map((message) => (message.id === messageId ? update(message) : message)));
  const setError = (error: string) => set({ error });

  function beginWork(id: string, onStop: () => void): () => void {
    work.set(id, onStop);
    set({ busy: true });
    return () => {
      if (work.get(id) !== onStop) return;
      work.delete(id);
      set({ busy: work.size > 0 });
      if (state.busy) return;
      saveSoon();
      if (state.messagesStatus === "loading") void loadMessages();
    };
  }

  function stop(): void {
    for (const onStop of [...work.values()]) onStop();
  }

  // Reads the chat from this phone if it is not in memory yet, then from the server.
  function show(id: string | null): void {
    const cached = id && find(id)?.messages === notLoaded ? cache.messages(id) : null;
    const conversations = cached ? state.conversations.map((item) => (item.id === id ? { ...item, messages: cached } : item)) : state.conversations;
    const messages = conversations.find((item) => item.id === id)?.messages ?? notLoaded;
    webChosen = false;
    set({
      conversations, activeId: id, error: "", reveal: null,
      includeWeb: lastWebChoice(messages),
      messagesStatus: id && messages === notLoaded && !loaded.has(id) ? "loading" : "ready"
    });
    void loadMessages();
  }

  async function loadMessages(): Promise<void> {
    const id = state.activeId;
    if (!id || !session || state.busy || loaded.has(id)) return;
    if (!state.cloudAvailable || !find(id)) {
      // Only the list tells whether this chat exists. It ends the loading state either way.
      if (state.messagesStatus === "loading" && !listing) void sync();
      return;
    }
    if (loading?.id === id) return;
    loading?.controller.abort();
    const started = era;
    const run = { id, controller: new AbortController() };
    loading = run;
    const page = await fetchConversationMessages(session.token, id, { limit: 100 }, run.controller.signal);
    if (loading !== run) return;
    loading = null;
    if (!page) {
      if (find(id)?.type === "group") await closeRevokedRoom(id);
      if (started !== era) return;
      if (state.activeId === id && find(id)?.messages === notLoaded) set({ messagesStatus: "failed" });
      return;
    }
    // A question sent while this was loading is newer than the page.
    if (state.busy) return;
    loaded.add(id);
    stored.add(id);
    forgetDeletedCases(page.deletedCaseIds ?? []);
    const server = page.messages.map(toLocalMessage).filter((message) => !message.caseReference || !deletedCases.has(message.caseReference.id));
    updateMessages(id, (local) => mergeServerMessages(local, server));
    if (state.activeId === id) set({ messagesStatus: "ready", includeWeb: webChosen ? state.includeWeb : lastWebChoice(find(id)?.messages ?? []) });
  }

  async function closeRevokedRoom(id: string): Promise<void> {
    const started = era;
    if (!session || !await isRoomRevoked(session.token, id) || started !== era) return;
    dropConversation(id);
    setError(text.roomEnded);
  }

  async function sync(): Promise<void> {
    if (!session) return;
    const run = ++syncRun;
    listing = true;
    const result = await fetchCloudConversations(session.token);
    if (run !== syncRun) return;
    listing = false;
    if (!session) return;
    if (!result?.available) {
      // A failed request keeps what is on screen. Only an answer that says "unavailable" turns the cloud features off.
      if (result) set({ cloudAvailable: false, cloudOff: true });
      if (state.messagesStatus === "loading") set({ messagesStatus: "failed" });
      return;
    }
    if (result.viewerId) storage.set(viewerKey, result.viewerId);
    const listed = new Set(result.conversations.map((item) => item.id));
    stored = listed;
    for (const { id, type, updatedAt } of result.conversations) {
      // Another device may have added messages. Study groups have live updates for that.
      if (type !== "group" && listedAt.get(id) !== updatedAt) {
        loaded.delete(id);
        if (loading?.id === id) cancelLoading();
      }
      listedAt.set(id, updatedAt);
    }
    const local = state.conversations.map((item) =>
      item.messages === notLoaded && item.type !== "group" && !listed.has(item.id) ? { ...item, messages: cache.messages(item.id) ?? notLoaded } : item
    );
    const openRoomGone = activeConversation(state)?.type === "group" && !listed.has(state.activeId ?? "");
    const summaries = result.conversations
      .filter((item) => !deleting.has(item.id))
      .map((item) => ({ ...item, title: renaming.get(item.id) ?? item.title }));
    const { conversations, localOnly } = mergeCloudList(local, summaries, state.activeId);
    set({
      conversations, cloudAvailable: true, cloudOff: false, viewerId: result.viewerId ?? state.viewerId,
      pendingImport: localOnly.filter((item) => !loaded.has(item.id)),
      error: state.error === connectionError ? "" : state.error
    });
    const missing = state.activeId !== null && !find(state.activeId);
    if (missing || (state.activeId === null && !chosen)) show(state.conversations[0]?.id ?? null);
    else {
      if (state.messagesStatus === "failed") set({ messagesStatus: "loading" });
      void loadMessages();
    }
    if (openRoomGone) setError(text.roomEnded);
    else if (missing) setError(text.notFound);
  }

  function cancelLoading(): void {
    loading?.controller.abort();
    loading = null;
  }

  function cancelSync(): void {
    syncRun += 1;
    listing = false;
  }

  // Call after a change to the account's chats. A list requested before it would undo the change on screen.
  function replaceRunningList(): void {
    if (listing) void sync();
  }

  async function checkHealth(): Promise<void> {
    const started = era;
    try {
      const response = await apiFetch(apiUrl("health"));
      if (!response.ok) return;
      const health: unknown = await response.json();
      if (started !== era) return;
      if (typeof health === "object" && health && "webAvailable" in health) set({ webAvailable: health.webAvailable === true });
    } catch (failure) {
      if (started !== era) return;
      connectionError = readableFailure(failure, "");
      if (session && !state.error) setError(connectionError);
    }
  }

  // Call with the session after sign-in and after each token renewal, and with null when it ends. Unsent text and chats
  // stay for the same person; erasing them on sign-out is `reset`.
  function setSession(next: ChatSession | null): void {
    const previous = session;
    session = next;
    if (!next) return;
    // Requests sent just before a renewal were refused with the old token.
    if (previous?.email === next.email) return previous.token === next.token ? undefined : refresh();
    if (owner !== next.email) restore(next.email);
    else if (state.error) setError("");
    refresh();
  }

  function restore(email: string): void {
    owner = email;
    let conversations: Conversation[] = [];
    try {
      conversations = cache.list(now());
    } catch {
      writable = false;
      state = { ...state, storageError: text.unreadable };
    }
    const last = storage.get(activeKey);
    chosen = requested !== null;
    state = { ...state, ready: true, conversations, viewerId: storage.get(viewerKey) };
    show(requested ?? (conversations.some((item) => item.id === last) ? last : conversations[0]?.id ?? null));
    requested = null;
  }

  function refresh(): void {
    if (!session || state.busy) return;
    void checkHealth();
    void sync();
  }

  // Forgets everything in memory. The caller has erased the phone's storage.
  function reset(): void {
    era += 1;
    clearTimeout(saveTimer);
    cancelLoading();
    cancelSync();
    session = null;
    owner = null;
    writable = true;
    connectionError = "";
    chosen = false;
    webChosen = false;
    stop();
    work.clear();
    loaded.clear();
    stored = new Set();
    listedAt.clear();
    deletedCases.clear();
    deleting.clear();
    renaming.clear();
    cache.reset();
    set(initialState);
  }

  function openConversation(id: string): void {
    if (!state.ready) requested = id;
    if (!state.ready || state.busy) return;
    chosen = true;
    if (id === state.activeId) setError("");
    else show(id);
  }

  function newCase(): void {
    if (state.busy) return;
    chosen = true;
    set({ drafts: { ...state.drafts, [newCaseKey]: "" } });
    show(null);
    set({ focusRequests: state.focusRequests + 1 });
  }

  const setDraft = (value: string) => set({ drafts: { ...state.drafts, [state.activeId ?? newCaseKey]: value } });

  function insertText(value: string): void {
    setDraft(appendToDraft(activeDraft(state), value));
    set({ focusRequests: state.focusRequests + 1 });
  }

  function setIncludeWeb(includeWeb: boolean): void {
    webChosen = true;
    // The first list must not replace New case, and this choice with it.
    chosen = true;
    set({ includeWeb });
  }

  async function streamAnswer({ conversationId, messageId, request }: AnswerRequest): Promise<AnswerOutcome> {
    const started = era;
    const controller = new AbortController();
    const end = beginWork(messageId, () => controller.abort());
    const batch = createEventBatcher((events) => {
      if (started === era) updateMessage(conversationId, messageId, (message) => events.reduce(applyEvent, message));
    });
    let status = 0;
    try {
      const response = await request(controller.signal);
      status = response.status;
      await readChatStream(response, batch.push);
      batch.flush();
      return "complete";
    } catch (failure) {
      batch.flush();
      if (started !== era) return "stopped";
      const stopped = controller.signal.aborted;
      const notice = stopped ? text.stopped : readableFailure(failure, text.failed);
      updateMessage(conversationId, messageId, (message) => settleAnswer(message, stopped ? "stopped" : "error", notice));
      if (stopped) return "stopped";
      setError(notice);
      // The server may have finished the answer. The next refresh reads its copy.
      loaded.delete(conversationId);
      return status === 401 ? "unauthorized" : "failed";
    } finally {
      end();
    }
  }

  // Sends a direct question. Study groups and documents have their own senders (see chat/slots.ts).
  async function send(input = activeDraft(state)): Promise<void> {
    const question = input.trim();
    if (!question || question.length > maxQuestionLength || state.busy || state.messagesStatus === "loading") return;
    if (!session) return setError(text.signIn);
    const open = activeConversation(state);
    if (open?.type === "group") return;
    if ((open?.messages.length ?? 0) >= fullChatLength) return setError(text.full);
    const started = era;
    let endCopy: (() => void) | undefined;
    if (open && isOnlyHere(open)) {
      let stopped = false;
      endCopy = beginWork(`copy-${open.id}`, () => { stopped = true; });
      const copied = await copyToAccount(open.id);
      if (started !== era) return;
      if (stopped || !copied || state.activeId !== open.id) {
        endCopy();
        if (!stopped && !copied) setError(text.notSent);
        return;
      }
    }
    const { token } = session;
    const current = activeConversation(state);
    const id = state.activeId ?? newId();
    const draftKey = state.activeId ?? newCaseKey;
    const includeWeb = state.includeWeb && state.webAvailable;
    const user: Message = { id: newId(), role: "user", text: question, includeWeb, sections: [], status: "complete" };
    const answer: Message = { id: newId(), role: "assistant", text: "", includeWeb, sections: [], status: "loading" };
    const history = requestHistory(current?.messages ?? []);
    const sent: Conversation = {
      ...current, id, title: current?.title ?? cutText(question, newTitleLength).trim(), updatedAt: now(), messages: [...(current?.messages ?? []), user, answer]
    };
    chosen = true;
    webChosen = false;
    if (state.messagesStatus === "ready") loaded.add(id);
    if (!current) startedListeners.forEach((notify) => notify(id));
    set({
      conversations: newestFirst([sent, ...state.conversations.filter((item) => item.id !== id)]),
      activeId: id, error: "", reveal: null, messagesStatus: "ready", drafts: { ...state.drafts, [draftKey]: "" }, endRequests: state.endRequests + 1
    });
    const answering = streamAnswer({
      conversationId: id,
      messageId: answer.id,
      request: (signal) => apiFetch(apiUrl("chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question, includeWeb, answerFormat: "combined", history, userMessageId: user.id, messageId: answer.id, sessionId: sessionId(), conversationId: id }),
        signal
      })
    });
    // The answer has marked the app busy by now, so the composer does not open in between.
    endCopy?.();
    const outcome = await answering;
    if (started !== era) return;
    if (outcome === "complete") stored.add(id);
    if (outcome === "unauthorized") set({ drafts: { ...state.drafts, [id]: question } });
  }

  async function sendFeedback(messageId: string, value: FeedbackValue, reason?: FeedbackReason): Promise<void> {
    const id = state.activeId;
    const target = find(id)?.messages.find((message) => message.id === messageId);
    if (!id || !target || !session) return;
    const started = era;
    updateMessage(id, messageId, (message) => ({ ...message, feedback: value, feedbackReason: value === message.feedback ? reason ?? message.feedbackReason : reason }));
    try {
      const response = await apiFetch(apiUrl("feedback"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.token}` },
        body: JSON.stringify({ messageId, feedback: value, includeWeb: target.includeWeb, reason, sessionId: sessionId(), conversationId: id })
      });
      if (response.ok) return;
      const data: unknown = await response.json().catch(() => null);
      throw new Error(typeof data === "object" && data && "error" in data && typeof data.error === "string" ? data.error : text.feedback);
    } catch (failure) {
      if (started !== era) return;
      updateMessage(id, messageId, (message) => ({ ...message, feedback: target.feedback, feedbackReason: target.feedbackReason }));
      setError(readableFailure(failure, text.feedback));
    }
  }

  // Adds a chat the server just created or joined. `messagesLoaded` is true when it is known to be empty.
  function upsertConversation(conversation: Conversation, messagesLoaded = false): void {
    if (messagesLoaded) {
      loaded.add(conversation.id);
      stored.add(conversation.id);
    } else loaded.delete(conversation.id);
    set({ conversations: newestFirst([conversation, ...state.conversations.filter((item) => item.id !== conversation.id)]) });
  }

  function hideConversation(id: string): void {
    loaded.delete(id);
    const wasOpen = state.activeId === id;
    set({ conversations: state.conversations.filter((item) => item.id !== id), pendingImport: state.pendingImport.filter((item) => item.id !== id) });
    if (wasOpen) show(null);
  }

  // Removes a chat from this phone only.
  function dropConversation(id: string): void {
    hideConversation(id);
    removedListeners.forEach((notify) => notify(id));
    replaceRunningList();
  }

  // The account does not have this chat, so changes to it stay on this phone. Before the first list this is not known.
  const isLocalChange = (id: string) => !session || state.cloudOff || state.pendingImport.some((item) => item.id === id);

  async function renameConversation(id: string, title: string): Promise<void> {
    const next = cutText(cleanConversationTitle(title), maxConversationTitleLength);
    const previous = find(id)?.title;
    if (!next || !previous || next === previous) return;
    const started = era;
    updateConversation(id, (item) => ({ ...item, title: next }));
    if (!session || isLocalChange(id)) return;
    renaming.set(id, next);
    const renamed = await renameCloudConversation(session.token, id, next);
    if (started !== era) return;
    // A later rename of the same chat is still on its way.
    if (renaming.get(id) === next) renaming.delete(id);
    if (renamed) return replaceRunningList();
    updateConversation(id, (item) => (item.title === next ? { ...item, title: previous } : item));
    setError(text.rename);
  }

  async function deleteConversation(id: string): Promise<void> {
    const found = find(id);
    if (!found) return;
    chosen = true;
    if (!session || isLocalChange(id)) return dropConversation(id);
    // Saving erases the messages of a hidden chat from the phone, so they are kept here in case it has to come back.
    const removed = found.messages === notLoaded ? { ...found, messages: cache.messages(id) ?? notLoaded } : found;
    const started = era;
    deleting.add(id);
    hideConversation(id);
    const deleted = await deleteCloudConversation(session.token, id);
    if (started !== era) return;
    deleting.delete(id);
    if (deleted) {
      removedListeners.forEach((notify) => notify(id));
      return replaceRunningList();
    }
    set({ conversations: newestFirst([removed, ...state.conversations.filter((item) => item.id !== id)]) });
    setError(text.remove);
  }

  // Deletes every chat of the account, not only the ones kept here. For a study group that means leaving it, as on the web.
  async function clearHistory(): Promise<void> {
    const started = era;
    let stopped = false;
    // Marks the app busy, so a question asked meanwhile cannot start a chat that would be deleted too.
    const end = beginWork("clear-history", () => { stopped = true; });
    if (session && !state.cloudAvailable && !state.cloudOff) {
      // Without the account's list nothing could be deleted there, and the phone's copies would be erased for nothing.
      await sync();
      if (started !== era) return;
      const reached = state.cloudAvailable || state.cloudOff;
      if (stopped || !reached) {
        end();
        if (!stopped) setError(text.clear);
        return;
      }
    }
    const before = state.conversations;
    const onlyHere = new Set(state.pendingImport.map((item) => item.id));
    const forget = (items: Conversation[]) => items.forEach(({ id }) => removedListeners.forEach((notify) => notify(id)));
    writable = true;
    chosen = true;
    cancelLoading();
    // A list requested earlier would bring the chats back.
    cancelSync();
    loaded.clear();
    set({ conversations: [], pendingImport: [], storageError: "" });
    show(null);
    saveNow();
    if (!session || !state.cloudAvailable) {
      end();
      return forget(before);
    }

    const { token } = session;
    let done = false;
    let left = before.filter((item) => !onlyHere.has(item.id));
    for (let round = 0; round < maxClearRounds && !stopped; round += 1) {
      const result = await fetchCloudConversations(token);
      if (started !== era) return;
      if (!result?.available) break;
      left = result.conversations.map((item) => fromSummary(item, before.find(({ id }) => id === item.id)?.messages));
      done = left.length === 0;
      if (done) break;
      const deleted = new Set<string>();
      await forEachLimited(left, async ({ id }) => {
        if (!stopped && await deleteCloudConversation(token, id)) deleted.add(id);
      });
      if (started !== era) return;
      left = left.filter((item) => !deleted.has(item.id));
      if (!deleted.size) break;
    }
    end();
    const kept = new Set(left.map((item) => item.id));
    forget(before.filter((item) => !kept.has(item.id)));
    if (!done) set({ conversations: newestFirst(left), error: text.clear });
  }

  const isOnlyHere = (chat: Conversation) => chat.type !== "group" && chat.messages.length > 0 && !stored.has(chat.id);

  // The first question creates its chat on the server. If the chat has earlier messages that exist only here, they must be
  // copied first: the server skips a later import, and its shorter copy would replace this one. Resolves to whether the
  // chat can be added to.
  async function copyToAccount(id: string): Promise<boolean> {
    const chat = find(id);
    if (!chat || !isOnlyHere(chat)) return true;
    if (!session) return false;
    const started = era;
    const { token } = session;
    if (!state.cloudAvailable) {
      const result = await fetchCloudConversations(token);
      if (started !== era || !result) return false;
      if (!result.available) return true;
    }
    return importChat(token, chat);
  }

  async function importChat(token: string, chat: Conversation): Promise<boolean> {
    const started = era;
    const result = await importLocalConversations(token, [chat]);
    if (started !== era || !result) return false;
    // The server only counts what it imported. It also skips chats it already has, and those are safe.
    if (!result.imported && !await fetchConversationMessages(token, chat.id, { limit: 1 })) return false;
    if (started !== era) return false;
    stored.add(chat.id);
    loaded.add(chat.id);
    set({ pendingImport: state.pendingImport.filter((item) => item.id !== chat.id) });
    return true;
  }

  // One request per chat, because the server's reply does not say which chats it skipped.
  async function importLocalChats(): Promise<void> {
    if (!session || !state.pendingImport.length) return;
    const started = era;
    const { token } = session;
    let failed = false;
    await forEachLimited(state.pendingImport, async ({ id }) => {
      const waiting = state.pendingImport.find((item) => item.id === id);
      if (started === era && waiting && !await importChat(token, find(id) ?? waiting)) failed = true;
    });
    if (failed && started === era) setError(text.import);
  }

  function forgetDeletedCases(ids: string[]): void {
    if (!ids.length) return;
    ids.forEach((id) => deletedCases.add(id));
    const gone = (message: Message) => message.caseReference !== undefined && deletedCases.has(message.caseReference.id);
    set({ conversations: state.conversations.map((item) => (item.messages.some(gone) ? { ...item, messages: item.messages.filter((message) => !gone(message)) } : item)) });
  }

  function subscribeTo<T>(group: Set<T>, listener: T): () => void {
    group.add(listener);
    return () => void group.delete(listener);
  }

  return {
    getState: () => state,
    subscribe: (listener: Listener) => subscribeTo(listeners, listener),
    onStarted: (listener: (id: string) => void) => subscribeTo(startedListeners, listener),
    onRemoved: (listener: (id: string) => void) => subscribeTo(removedListeners, listener),
    setSession, refresh, reset, saveNow,
    openConversation, newCase, renameConversation, deleteConversation, clearHistory, importLocalChats, copyToAccount,
    setDraft, insertText, setIncludeWeb, setError, send, stop, sendFeedback,
    streamAnswer, beginWork, upsertConversation, dropConversation, updateConversation, updateMessages, forgetDeletedCases,
    reveal: (id: string) => set({ reveal: { id } }),
    showEnd: () => set({ endRequests: state.endRequests + 1 })
  };
}
