import { chatRequestSchema, type ChatRequest } from "@pluto/shared/contract";

export const MAX_QUESTION_LENGTH = 2000;

type ChatRequestInput = {
  question: string;
  includeWeb: boolean;
  history: ChatRequest["history"];
  userMessageId: string;
  messageId: string;
  conversationId: string;
  sessionId: string;
};

// Builds only the keys the chat endpoint accepts. The schema is strict, so a stray key fails here instead of on the server.
export function buildChatRequest(input: ChatRequestInput): ChatRequest {
  return chatRequestSchema.parse({
    question: input.question,
    includeWeb: input.includeWeb,
    answerFormat: "combined",
    history: input.history,
    userMessageId: input.userMessageId,
    messageId: input.messageId,
    conversationId: input.conversationId,
    sessionId: input.sessionId
  });
}
