import { useSyncExternalStore } from "react";
import { conversationStore } from "@/conversations";
import { onUserStoreCleared, userStore } from "@/storage/local-store";
import { createSeenGroups, findUnreadGroups, sameGroups } from "./seen-groups";

const seenGroups = createSeenGroups(userStore);
onUserStoreCleared(seenGroups.reset);

let unread: ReadonlySet<string> = new Set();

// Keeps the same object until the unread groups really change, as useSyncExternalStore needs.
function readUnread(): ReadonlySet<string> {
  const { conversations, activeId } = conversationStore.getState();
  const next = findUnreadGroups(conversations, activeId, seenGroups.read());
  if (!sameGroups(unread, next)) unread = next;
  return unread;
}

function subscribe(listener: () => void): () => void {
  const stopChats = conversationStore.subscribe(listener);
  const stopSeen = seenGroups.subscribe(listener);
  return () => {
    stopChats();
    stopSeen();
  };
}

export function markGroupSeen(id: string, at = Date.now()): void {
  seenGroups.markSeen(id, at);
}

// The open group would be marked as seen again at once, so it is closed first, as on the web.
export function markGroupUnread(id: string): void {
  if (conversationStore.getState().activeId === id) conversationStore.newCase();
  seenGroups.markUnread(id);
}

// IDs of the study groups that show an unread dot.
export function useUnreadGroups(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, readUnread);
}
