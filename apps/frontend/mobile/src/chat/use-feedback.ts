import { useCallback } from "react";
import type { FeedbackValue } from "@pluto/shared/contract";
import { submitFeedback } from "@/api/chat";
import { isUnauthorizedError } from "@/api/client";
import { appSessionId } from "@/chat/ids";
import type { ChatMessage } from "@/chat/types";
import { useSession } from "@/session/session-context";

type FeedbackOptions = {
  conversationId: string;
  updateMessage: (id: string, update: (message: ChatMessage) => ChatMessage) => void;
};

// Shows the choice at once. If the server refuses it, the previous choice returns and a retry note appears.
export function useMessageFeedback({ conversationId, updateMessage }: FeedbackOptions) {
  const { token, expireSession } = useSession();
  return useCallback((message: ChatMessage, value: FeedbackValue) => {
    if (!token) return;
    const previous = message.feedback;
    updateMessage(message.id, (current) => ({ ...current, feedback: value, feedbackError: false }));
    void submitFeedback({
      token,
      messageId: message.id,
      feedback: value,
      includeWeb: message.includeWeb,
      conversationId,
      sessionId: appSessionId()
    }).catch((failure: unknown) => {
      if (isUnauthorizedError(failure)) void expireSession();
      updateMessage(message.id, (current) => ({ ...current, feedback: previous, feedbackError: true }));
    });
  }, [token, conversationId, expireSession, updateMessage]);
}
