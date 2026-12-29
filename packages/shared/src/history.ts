import { config, z } from "zod";

config({ jitless: true }); // Same CSP-friendly zod setting as auth.ts.
import { answerHistoryTurn, caseReferenceSchema, feedbackReasonSchema, roomCalcSchema, feedbackValueSchema, maxMentionsPerMessage, mentionIdSchema, sectionStateSchema, type ChatRequest } from "./contract";

/** Shared by the saved-chat cache and the server contract. One longer title makes the whole saved history fail to restore. */
export const maxConversationTitleLength = 100;

export function cleanConversationTitle(title: string): string {
  return title.trim().slice(0, maxConversationTitleLength).trimEnd();
}

export const messageSchema = z.object({
  id: z.string(), role: z.enum(["user", "assistant"]), text: z.string().max(100000),
  includeWeb: z.boolean(), sections: z.array(sectionStateSchema).max(2),
  status: z.enum(["loading", "complete", "error", "stopped"]),
  feedback: feedbackValueSchema.optional(),
  feedbackReason: feedbackReasonSchema.optional(),
  seq: z.string().optional(),
  senderId: z.string().optional(),
  senderName: z.string().optional(),
  // Study group messages only. Kept so a reload still highlights the mentions.
  mentions: z.array(mentionIdSchema).max(maxMentionsPerMessage).optional(),
  // Study group messages only: a calculator every member sees and can fill in.
  calc: roomCalcSchema.optional(),
  caseReference: caseReferenceSchema.optional()
});
export type Message = z.infer<typeof messageSchema>;
const conversationSchema = z.object({
  id: z.string(), title: z.string().max(maxConversationTitleLength), updatedAt: z.number(), messages: z.array(messageSchema).max(100),
  type: z.enum(["direct", "group"]).optional(),
  role: z.enum(["owner", "member"]).optional(),
  memberCount: z.number().int().min(1).optional()
});
export type Conversation = z.infer<typeof conversationSchema>;
export const historySchema = z.object({ version: z.literal(1), conversations: z.array(conversationSchema).max(30) });
export const historyKey = "pluto-chats-v1";
export const CHAT_RETENTION_DAYS = 15;
export const CHAT_TTL_MS = CHAT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function restoreHistory(value: string, now = Date.now()): Conversation[] {
  const data = historySchema.parse(JSON.parse(value));
  return data.conversations
    .filter((conversation) => !(conversation.updatedAt > 0 && now - conversation.updatedAt > CHAT_TTL_MS))
    .map((conversation) => ({
      ...conversation,
      messages: conversation.messages.map((message) => ({
        ...message,
        status: message.status === "loading" ? "stopped" : message.status,
        sections: message.sections.map((section) => ({ ...section, status: section.status === "loading" ? "stopped" : section.status }))
      }))
    }));
}

export function requestHistory(messages: Message[]): ChatRequest["history"] {
  messages = messages.filter((message) => !message.caseReference);
  const start = messages.map((message, index) => message.role === "user" ? index : -1).filter((index) => index >= 0).slice(-3)[0];
  if (start === undefined) return [];
  const turns = messages.slice(start).flatMap((message): ChatRequest["history"] => {
    if (message.role === "user") return [{ role: "user", content: message.text.slice(0, 2000), includeWeb: message.includeWeb }];
    const turn = answerHistoryTurn(message.sections, message.status);
    return turn ? [turn] : [];
  }).slice(-6);
  while (turns[0]?.role === "assistant" || new TextEncoder().encode(JSON.stringify(turns)).length > 50000) turns.shift();
  return turns;
}
