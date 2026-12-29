/*
 * Chats: the list, the open chat, its messages, unsent text and the copy saved on this phone.
 *
 * Read in components with `useConversations(selector)`. A selector must return something kept in the state, not a new
 * object or array, or the component renders forever. Ready-made: activeConversation, activeMessages, activeDraft.
 * The fields are described on ConversationState in state.ts.
 *
 * Act from anywhere with `conversationStore`:
 *   Chats       openConversation(id), newCase(), renameConversation(id, title), deleteConversation(id), clearHistory(),
 *               importLocalChats() for state.pendingImport, refresh()
 *               copyToAccount(id) before anything but send() adds to a chat on the server. If it resolves to false, do not go on
 *   Composer    setDraft(text), insertText(text) adds a line and focuses, setIncludeWeb(bool), send(), stop(), setError(text)
 *   Answers     sendFeedback(messageId, value, reason?), reveal(id) scrolls to a message or calculator,
 *               showEnd() scrolls to the newest message; send() does this itself
 *   Features    upsertConversation(chat, messagesLoaded?), dropConversation(id) removes it from this phone only,
 *               updateConversation(id, fn), updateMessages(id, fn), forgetDeletedCases(caseIds)
 *               streamAnswer({ conversationId, messageId, request }) streams into a loading message, with batching, stop
 *               and errors. beginWork(id, onStop) marks the app busy until the function it returns is called; the stop
 *               button calls onStop.
 *   Events      onStarted(fn) when New case gets its ID, before it is shown; onRemoved(fn) when a chat is deleted
 *
 * Opening, starting and sending do nothing while state.busy is true, so disable those controls then, as the web does.
 * Signing out erases the phone's copy and resets the store. An expired session keeps both for the same person.
 */
import { randomUUID } from "expo-crypto";
import { useSyncExternalStore } from "react";
import { appSessionId } from "@/session/app-session-id";
import { onUserStoreCleared, userStore } from "@/storage/local-store";
import type { ConversationState } from "./state";
import { createConversationStore } from "./store";

export const conversationStore = createConversationStore({ storage: userStore, newId: randomUUID, sessionId: appSessionId });
onUserStoreCleared(conversationStore.reset);

export function useConversations<T>(select: (state: ConversationState) => T): T {
  return useSyncExternalStore(conversationStore.subscribe, () => select(conversationStore.getState()));
}

export { activeConversation, activeDraft, activeMessages, maxQuestionLength, newCaseKey, notLoaded, type ConversationState } from "./state";
export type { AnswerOutcome, AnswerRequest } from "./store";
