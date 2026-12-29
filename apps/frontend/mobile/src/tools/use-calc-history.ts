import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { CalcItem } from "@pluto/shared/calculators/history";
import type { ToolState } from "@pluto/shared/calculators/values";
import { userStore } from "@/storage/local-store";
import { createCalcHistoryStore, newChatKey } from "./calc-history-store";

const store = createCalcHistoryStore(userStore);

export type ChatCalculators = {
  items: CalcItem[];
  // Returns the new item's ID, so the chat can scroll to it. `afterId` is the last message at that moment.
  add: (toolId: string, afterId: string | null) => string;
  update: (id: string, state: ToolState, result: string | null) => void;
  remove: (id: string) => void;
};

// The calculators opened in one chat. A chat that has no ID yet passes null.
export function useCalcHistory(conversationId: string | null): ChatCalculators {
  const chat = conversationId ?? newChatKey;
  const subscribe = useCallback((notify: () => void) => store.subscribe(chat, notify), [chat]);
  const items = useSyncExternalStore(subscribe, () => store.read(chat));
  return useMemo(
    () => ({
      items,
      add: (toolId, afterId) => store.add(chat, toolId, afterId),
      update: (id, state, result) => store.update(chat, id, state, result),
      remove: (id) => store.remove(chat, id)
    }),
    [chat, items]
  );
}

// Call when the first message gives a new chat its ID.
export function keepNewChatCalculators(conversationId: string): void {
  store.move(newChatKey, conversationId);
}

// Call when a chat is deleted.
export function deleteChatCalculators(conversationId: string): void {
  store.clear(conversationId);
}
