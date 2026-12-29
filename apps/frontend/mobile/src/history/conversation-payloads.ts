// Boundary validation for /api/conversations responses. Pure: no React Native or `@/` imports.
import { conversationSummarySchema, type ConversationSummary } from "@pluto/shared/contract";
import { z } from "zod";

const listSchema = z.object({ available: z.boolean(), conversations: z.array(z.unknown()) });
const conversationEnvelopeSchema = z.object({ conversation: conversationSummarySchema });
const deleteEnvelopeSchema = z.object({ ok: z.literal(true) });

export type ConversationListResult = { available: boolean; conversations: ConversationSummary[] };

/** Malformed rows are dropped one at a time, so a single bad row cannot hide the rest of the history. */
export function parseConversationList(payload: unknown): ConversationListResult {
  const list = listSchema.parse(payload);
  const conversations: ConversationSummary[] = [];
  for (const item of list.conversations) {
    const summary = conversationSummarySchema.safeParse(item);
    if (summary.success) conversations.push(summary.data);
  }
  return { available: list.available, conversations };
}

export function parseConversation(payload: unknown): ConversationSummary {
  return conversationEnvelopeSchema.parse(payload).conversation;
}

export function parseDeleteResult(payload: unknown): void {
  deleteEnvelopeSchema.parse(payload);
}
