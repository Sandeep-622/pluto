import { randomUUID } from "expo-crypto";
import { useCallback, useRef, useState } from "react";
import { streamChatAnswer } from "@/api/chat";
import { ApiError, isUnauthorizedError } from "@/api/client";
import { apiFailureNotice, streamFailureNotice } from "@/chat/errors";
import { requestHistory } from "@/chat/history";
import { appSessionId } from "@/chat/ids";
import { createAnswerMessage, createUserMessage, updateMessageById } from "@/chat/messages";
import { buildChatRequest, MAX_QUESTION_LENGTH } from "@/chat/request";
import { applyStreamEvent, failMessage, stopMessage } from "@/chat/stream-reducer";
import type { ChatMessage } from "@/chat/types";
import { useSession } from "@/session/session-context";

type ActiveRun = { id: number; controller: AbortController };

type ChatController = {
  conversationId: string;
  messages: ChatMessage[];
  includeWeb: boolean;
  busy: boolean;
  setIncludeWeb: (value: boolean) => void;
  send: (question: string) => void;
  stop: () => void;
  startNewChat: () => void;
  updateMessage: (id: string, update: (message: ChatMessage) => ChatMessage) => void;
};

function failureNotice(failure: unknown): string {
  return failure instanceof ApiError ? apiFailureNotice(failure.status, failure.message) : streamFailureNotice(failure);
}

export function useChat(): ChatController {
  const { token, expireSession } = useSession();
  const [conversationId, setConversationId] = useState(randomUUID);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [includeWeb, setIncludeWeb] = useState(true);
  const [busy, setBusy] = useState(false);
  // The ref, not the busy state, guards sends: a second tap before re-render must not start a second answer.
  const activeRun = useRef<ActiveRun | null>(null);
  const runCount = useRef(0);

  const updateMessage = useCallback((id: string, update: (message: ChatMessage) => ChatMessage) => {
    setMessages((list) => updateMessageById(list, id, update));
  }, []);

  const send = useCallback((question: string) => {
    const text = question.trim();
    if (!token || !text || text.length > MAX_QUESTION_LENGTH || activeRun.current) return;
    const userMessageId = randomUUID();
    const messageId = randomUUID();
    const request = buildChatRequest({
      question: text,
      includeWeb,
      history: requestHistory(messages),
      userMessageId,
      messageId,
      conversationId,
      sessionId: appSessionId()
    });
    const controller = new AbortController();
    runCount.current += 1;
    const run: ActiveRun = { id: runCount.current, controller };
    activeRun.current = run;
    setBusy(true);
    setMessages((list) => [...list, createUserMessage(userMessageId, text, includeWeb), createAnswerMessage(messageId, includeWeb)]);

    void streamChatAnswer({
      token,
      request,
      signal: controller.signal,
      onEvent: (event) => updateMessage(messageId, (message) => applyStreamEvent(message, event))
    })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) {
          updateMessage(messageId, stopMessage);
          return;
        }
        if (isUnauthorizedError(failure)) void expireSession();
        updateMessage(messageId, (message) => failMessage(message, failureNotice(failure)));
      })
      .finally(() => {
        if (activeRun.current?.id !== run.id) return;
        activeRun.current = null;
        setBusy(false);
      });
  }, [token, includeWeb, messages, conversationId, expireSession, updateMessage]);

  const stop = useCallback(() => {
    activeRun.current?.controller.abort();
  }, []);

  // A new chat stops any answer still streaming. Its late events find no message in the empty list and change nothing.
  const startNewChat = useCallback(() => {
    activeRun.current?.controller.abort();
    activeRun.current = null;
    setBusy(false);
    setMessages([]);
    setIncludeWeb(true);
    setConversationId(randomUUID());
  }, []);

  return { conversationId, messages, includeWeb, busy, setIncludeWeb, send, stop, startNewChat, updateMessage };
}
