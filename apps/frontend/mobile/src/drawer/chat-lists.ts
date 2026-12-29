import type { Conversation } from "@pluto/shared/history";

export type ChatKind = "group" | "case";
export const kindOf = (chat: Conversation): ChatKind => (chat.type === "group" ? "group" : "case");

// Chats arrive newest first. Pinned ones move to the top of their own list and stay in that order.
export function chatLists(chats: Conversation[], pinned: string[]): { groups: Conversation[]; cases: Conversation[] } {
  const listOf = (kind: ChatKind) => {
    const list = chats.filter((chat) => kindOf(chat) === kind);
    return [...list.filter((chat) => pinned.includes(chat.id)), ...list.filter((chat) => !pinned.includes(chat.id))];
  };
  return { groups: listOf("group"), cases: listOf("case") };
}
