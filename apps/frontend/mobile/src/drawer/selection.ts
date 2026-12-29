import type { ChatKind } from "./chat-lists";

// The chats picked by long press. Groups and cases are never mixed. Null when nothing is picked.
export type Selection = { kind: ChatKind; ids: string[] } | null;

export function addToSelection(selection: Selection, kind: ChatKind, id: string): Selection {
  if (!selection) return { kind, ids: [id] };
  if (selection.kind !== kind || selection.ids.includes(id)) return selection;
  return { kind, ids: [...selection.ids, id] };
}

export function toggleInSelection(selection: Selection, kind: ChatKind, id: string): Selection {
  if (!selection?.ids.includes(id)) return addToSelection(selection, kind, id);
  const ids = selection.ids.filter((other) => other !== id);
  return ids.length ? { kind: selection.kind, ids } : null;
}

// A picked chat can disappear when the list is refreshed from the server.
export function keepListed(selection: Selection, listed: { id: string }[]): Selection {
  const ids = selection?.ids.filter((id) => listed.some((chat) => chat.id === id)) ?? [];
  return selection && ids.length ? { kind: selection.kind, ids } : null;
}

export type ChatAction = "invite" | "pin" | "rename" | "unread" | "leave" | "delete";

// Leaving a group is offered only for the open chat, as on the web.
export function actionsFor(kind: ChatKind, count: number, isOpenChat = false): ChatAction[] {
  if (kind === "group") {
    if (count > 1) return ["pin", "unread"];
    return isOpenChat ? ["invite", "pin", "unread", "leave"] : ["invite", "pin", "unread"];
  }
  return count === 1 ? ["pin", "rename", "delete"] : ["pin", "delete"];
}
