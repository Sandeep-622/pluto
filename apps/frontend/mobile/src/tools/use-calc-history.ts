import { useCallback, useSyncExternalStore } from "react";
import type { CalcItem } from "@pluto/shared/calculators/history";
import type { ToolState } from "@pluto/shared/calculators/values";
import { onUserStoreCleared, userStore } from "@/storage/local-store";
import { createCalcHistoryStore, newChatKey } from "./calc-history-store";

// In every function a null conversation is New case, before it has an ID.
type ConversationId = string | null;

const store = createCalcHistoryStore(userStore);
onUserStoreCleared(store.reset);

const chatOf = (conversationId: ConversationId) => conversationId ?? newChatKey;

// The calculators opened in one chat.
export function useCalcItems(conversationId: ConversationId): CalcItem[] {
  const chat = chatOf(conversationId);
  const subscribe = useCallback((notify: () => void) => store.subscribe(chat, notify), [chat]);
  return useSyncExternalStore(subscribe, () => store.read(chat));
}

// Returns the new item's ID. `afterId` is the last message at that moment.
export function addCalculator(conversationId: ConversationId, toolId: string, afterId: string | null): string {
  return store.add(chatOf(conversationId), toolId, afterId);
}

export function updateCalculator(conversationId: ConversationId, id: string, state: ToolState, result: string | null): void {
  store.update(chatOf(conversationId), id, state, result);
}

export function removeCalculator(conversationId: ConversationId, id: string): void {
  store.remove(chatOf(conversationId), id);
}

// Call when the first message gives a new chat its ID.
export function keepNewChatCalculators(conversationId: string): void {
  store.move(newChatKey, conversationId);
}

// Call when a chat is deleted.
export function deleteChatCalculators(conversationId: string): void {
  store.clear(conversationId);
}
