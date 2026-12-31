import type { ConversationSummary } from "@pluto/shared/contract";
import type { Conversation, Message } from "@pluto/shared/history";

export const maxConversations = 30;
export const maxQuestionLength = 2000;
// The server keeps 100 messages per chat. A question adds two.
export const fullChatLength = 98;
export const newCaseKey = "new";

// Marks a chat whose messages are still on disk or on the server. Compared by reference.
export const notLoaded: Message[] = [];

export type ConversationState = {
  // False until the phone's saved chats have been read.
  ready: boolean;
  // Direct chats and study groups, newest first.
  conversations: Conversation[];
  // Null while New case is open.
  activeId: string | null;
  // About the open chat. "failed" means it is neither saved on this phone nor reachable.
  messagesStatus: "ready" | "loading" | "failed";
  // Unsent text by chat ID, or by newCaseKey.
  drafts: Record<string, string>;
  includeWeb: boolean;
  webAvailable: boolean;
  // Whether the server stores chats at all. Groups and documents need it.
  cloudAvailable: boolean;
  // The server answered that it keeps no chats. While both are false, nobody knows yet: the first list has not arrived.
  cloudOff: boolean;
  // This person's ID inside study groups.
  viewerId: string | null;
  // An answer is streaming, or another feature called beginWork.
  busy: boolean;
  error: string;
  storageError: string;
  // Chats that exist only on this phone and can be copied to the account.
  pendingImport: Conversation[];
  // Asks the message list to scroll to a message or calculator.
  reveal: { id: string } | null;
  // Goes up each time the message list should return to its end.
  endRequests: number;
  // Goes up each time the composer should take the keyboard.
  focusRequests: number;
};

export const initialState: ConversationState = {
  ready: false,
  conversations: [],
  activeId: null,
  messagesStatus: "ready",
  drafts: {},
  includeWeb: true,
  webAvailable: true,
  cloudAvailable: false,
  cloudOff: false,
  viewerId: null,
  busy: false,
  error: "",
  storageError: "",
  pendingImport: [],
  reveal: null,
  endRequests: 0,
  focusRequests: 0
};

export const activeConversation = (state: ConversationState) => state.conversations.find((item) => item.id === state.activeId);
export const activeMessages = (state: ConversationState) => activeConversation(state)?.messages ?? notLoaded;
export const activeDraft = (state: ConversationState) => state.drafts[state.activeId ?? newCaseKey] ?? "";

export function newestFirst(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, maxConversations);
}

// The "Only books" choice follows the last question of the chat that is open.
export function lastWebChoice(messages: Message[]): boolean {
  return messages.findLast((message) => message.role === "user")?.includeWeb ?? true;
}

// Cuts text without leaving half an emoji at the end.
export const cutText = (text: string, limit: number) => text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");

// The server cuts a new chat's title too, and what was half an emoji there can arrive as a replacement character.
const readableTitle = (title: string) => title.replace(/[\uD800-\uDBFF\uFFFD]$/, "").trimEnd() || title;

export const fromSummary = ({ id, title, updatedAt, type, role, memberCount }: ConversationSummary, messages = notLoaded): Conversation =>
  ({ id, title: readableTitle(title), updatedAt, type, role, memberCount, messages });

// The server decides which chats exist. Direct chats it does not know stay as chats on this phone only. A study group it
// does not list is dropped, because this person is no longer a member. The open chat is kept even when it is too old for
// this phone's list, because a link can open any chat.
export function mergeCloudList(items: Conversation[], summaries: ConversationSummary[], openId: string | null): { conversations: Conversation[]; localOnly: Conversation[] } {
  const known = new Map(items.map((item) => [item.id, item]));
  const listed = new Set(summaries.map((item) => item.id));
  const localOnly = items.filter((item) => item.type !== "group" && !listed.has(item.id) && item.messages.length > 0);
  const all = [...summaries.map((item) => fromSummary(item, known.get(item.id)?.messages)), ...localOnly];
  const newest = newestFirst(all);
  const open = all.find((item) => item.id === openId);
  return { conversations: open && !newest.includes(open) ? [...newest.slice(0, -1), open] : newest, localOnly };
}

const comparedKeys = ["seq", "text", "status", "includeWeb", "feedback", "feedbackReason", "senderId", "senderName", "sections", "mentions", "calc", "caseReference"] as const;
const sameMessage = (a: Message, b: Message) => comparedKeys.every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]));

// The server's copy wins. Unchanged messages keep their identity, so opening a saved chat does not redraw it. Questions
// that never reached the server stay at the end.
export function mergeServerMessages(local: Message[], server: Message[]): Message[] {
  const known = new Map(local.map((message) => [message.id, message]));
  const listed = new Set(server.map((message) => message.id));
  const lastShared = local.findLastIndex((message) => listed.has(message.id));
  const unsent = lastShared === -1 && server.length > 0 ? [] : local.slice(lastShared + 1);
  const merged = server.map((message) => {
    const current = known.get(message.id);
    return current && sameMessage(current, message) ? current : message;
  });
  const next = [...merged, ...unsent];
  return next.length === local.length && next.every((message, index) => message === local[index]) ? local : next;
}

export function settleAnswer(answer: Message, status: "stopped" | "error", notice: string): Message {
  const sections = answer.sections.length
    ? answer.sections.map((section) => section.status === "loading" ? { ...section, status, notice: [section.notice, notice].filter(Boolean).join("\n") } : section)
    : [{ kind: answer.includeWeb ? "combined" as const : "books" as const, text: "", sources: [], status, notice }];
  return { ...answer, status, sections };
}

export function appendToDraft(draft: string, text: string): string {
  return cutText(draft.trim() ? `${draft.trimEnd()}\n${text}` : text, maxQuestionLength);
}
