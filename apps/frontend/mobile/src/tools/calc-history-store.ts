import { addCalcItem, calcHistoryKey, moveCalcItems, parseCalcHistory, removeCalcItem, updateCalcItem, type CalcHistory, type CalcItem } from "@pluto/shared/calculators/history";
import type { ToolState } from "@pluto/shared/calculators/values";

type Storage = { get: (key: string) => string | null; set: (key: string, value: string) => boolean; remove: (key: string) => void };

export type CalcHistoryStore = ReturnType<typeof createCalcHistoryStore>;

export const newChatKey = "new";
const noItems: CalcItem[] = [];
const isText = (value: unknown): value is string => typeof value === "string";

// Saved calculators are read back unchecked, and one in a broken form would crash the chat.
function isCalculator(item: Partial<CalcItem> | null | undefined): item is CalcItem {
  return isText(item?.id) && isText(item.toolId) && (item.afterId === null || isText(item.afterId)) && (item.result === null || isText(item.result))
    && typeof item.state === "object" && item.state !== null && Object.values(item.state).every(isText);
}

// The web's rules with one saved entry per chat, so typing in a card never rewrites the other chats' calculators.
export function createCalcHistoryStore(storage: Storage) {
  const loaded = new Map<string, CalcItem[]>();
  const listeners = new Map<string, Set<() => void>>();
  const storageKey = (chat: string) => `${calcHistoryKey}:${chat}`;

  function read(chat: string): CalcItem[] {
    const known = loaded.get(chat);
    if (known) return known;
    const saved: unknown = parseCalcHistory(storage.get(storageKey(chat)))[chat];
    const items = Array.isArray(saved) ? saved.filter(isCalculator) : noItems;
    loaded.set(chat, items);
    return items;
  }

  function write(chat: string, items: CalcItem[]): void {
    if (items === read(chat)) return;
    loaded.set(chat, items);
    if (items.length) storage.set(storageKey(chat), JSON.stringify({ [chat]: items }));
    else storage.remove(storageKey(chat));
    listeners.get(chat)?.forEach((notify) => notify());
  }

  const change = (chat: string, update: (history: CalcHistory) => CalcHistory) => write(chat, update({ [chat]: read(chat) })[chat] ?? noItems);

  return {
    read,
    subscribe(chat: string, notify: () => void): () => void {
      const current = listeners.get(chat) ?? new Set();
      listeners.set(chat, current.add(notify));
      return () => {
        current.delete(notify);
        if (current.size) return;
        listeners.delete(chat);
        loaded.delete(chat);
      };
    },
    add(chat: string, toolId: string, afterId: string | null, at = Date.now()): string {
      let id = `calc-${at.toString(36)}`;
      while (read(chat).some((item) => item.id === id)) id += "x";
      change(chat, (history) => addCalcItem(history, chat, { id, toolId, afterId, at }));
      return id;
    },
    update: (chat: string, id: string, state: ToolState, result: string | null) => change(chat, (history) => updateCalcItem(history, chat, id, { state, result })),
    remove: (chat: string, id: string) => change(chat, (history) => removeCalcItem(history, chat, id)),
    // Forgets the copies in memory. The caller has erased storage.
    reset(): void {
      loaded.clear();
      listeners.forEach((group) => group.forEach((notify) => notify()));
    },
    clear: (chat: string) => write(chat, noItems),
    // A new chat gets its ID with the first message: carry its calculators over.
    move(from: string, to: string): void {
      if (from === to || !read(from).length) return;
      const moved = moveCalcItems({ [from]: read(from), [to]: read(to) }, from, to);
      write(to, moved[to]);
      write(from, noItems);
    }
  };
}
