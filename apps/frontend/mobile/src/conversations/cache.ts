import { historyKey, restoreHistory, type Conversation, type Message } from "@pluto/shared/history";
import { maxConversations, notLoaded } from "./state";

export type KeyValueStore = { get: (key: string) => string | null; set: (key: string, value: string) => boolean; remove: (key: string) => void };

const maxSavedMessages = 100;
const messagesKey = (id: string) => `${historyKey}:${id}`;
const encode = (conversations: Conversation[]) => JSON.stringify({ version: 1, conversations });

// Earlier versions could save a study group with 0 members, which made the whole list unreadable.
function withoutBadCounts(value: string): string {
  return JSON.stringify(JSON.parse(value), (key, item: unknown) => (key === "memberCount" && item === 0 ? undefined : item));
}

function restore(value: string, now: number): Conversation[] {
  try {
    return restoreHistory(value, now);
  } catch {
    return restoreHistory(withoutBadCounts(value), now);
  }
}

function savedIds(index: string): string[] {
  const { conversations } = JSON.parse(index) as { conversations: { id: string }[] };
  return conversations.map((item) => item.id);
}

// The web keeps every chat in one entry. Here the list and each chat's messages are separate entries in the same format,
// so opening the app reads one chat instead of thirty, and an answer rewrites only its own chat.
export function createConversationCache(storage: KeyValueStore) {
  let index = "";
  let onDisk = new Set<string>();
  let written = new Map<string, Message[]>();

  return {
    // Throws when the saved list cannot be read. Chats older than 15 days are left out.
    list(now: number): Conversation[] {
      const saved = storage.get(historyKey);
      if (saved === null) return [];
      const conversations = restore(saved, now);
      index = saved;
      onDisk = new Set(savedIds(saved));
      return conversations.map((item) => ({ ...item, messages: notLoaded }));
    },

    messages(id: string): Message[] | null {
      const saved = storage.get(messagesKey(id));
      if (saved === null) return null;
      try {
        // The list already dropped expired chats, so age is not checked again here.
        const messages = restore(saved, 0)[0]?.messages ?? null;
        if (messages) written.set(id, messages);
        return messages;
      } catch {
        return null;
      }
    },

    save(conversations: Conversation[]): boolean {
      const kept = conversations.slice(0, maxConversations);
      let ok = true;
      for (const item of kept) {
        if (item.messages === notLoaded || written.get(item.id) === item.messages) continue;
        if (storage.set(messagesKey(item.id), encode([{ ...item, messages: item.messages.slice(-maxSavedMessages) }]))) written.set(item.id, item.messages);
        else ok = false;
      }
      const nextIndex = encode(kept.map((item) => ({ ...item, messages: [] })));
      if (nextIndex !== index) {
        if (storage.set(historyKey, nextIndex)) index = nextIndex;
        else ok = false;
      }
      const ids = new Set(kept.map((item) => item.id));
      for (const id of onDisk) {
        if (ids.has(id)) continue;
        storage.remove(messagesKey(id));
        written.delete(id);
      }
      onDisk = ids;
      return ok;
    },

    // Call after the storage itself was erased.
    reset(): void {
      index = "";
      onDisk = new Set();
      written = new Map();
    }
  };
}
