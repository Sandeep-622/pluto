import { useCallback, useEffect, useState } from "react";
import { fetchMessagePage } from "@/api/chat";
import { ApiError, isUnauthorizedError } from "@/api/client";
import { apiFailureNotice, LOAD_FAILED, SIGN_IN_TO_VIEW } from "@/chat/errors";
import { mergeOlderMessages, toChatMessage, updateMessageById } from "@/chat/messages";
import type { ChatMessage } from "@/chat/types";
import { useSession } from "@/session/session-context";

type ConversationState = {
  conversationId: string;
  status: "ready" | "failed";
  messages: ChatMessage[];
  nextCursor?: string;
  notice?: string;
  olderLoading: boolean;
};

function loadFailureNotice(failure: unknown): string {
  return failure instanceof ApiError ? apiFailureNotice(failure.status, failure.message) : LOAD_FAILED;
}

// State is keyed by conversation ID, so a route change never shows the previous conversation while the next one loads.
export function useConversation(conversationId: string) {
  const { token, expireSession } = useSession();
  const [state, setState] = useState<ConversationState | null>(null);
  const [attempt, setAttempt] = useState(0);
  const current = state?.conversationId === conversationId ? state : null;

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    fetchMessagePage({ token, conversationId, signal: controller.signal })
      .then((page) => {
        if (controller.signal.aborted) return;
        setState({
          conversationId,
          status: "ready",
          messages: page.messages.map(toChatMessage),
          nextCursor: page.nextCursor,
          olderLoading: false
        });
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        if (isUnauthorizedError(failure)) void expireSession();
        setState({ conversationId, status: "failed", messages: [], notice: loadFailureNotice(failure), olderLoading: false });
      });
    return () => controller.abort();
  }, [token, conversationId, attempt, expireSession]);

  const loadOlder = useCallback(() => {
    const before = current?.nextCursor;
    if (!token || !before || current?.olderLoading) return;
    setState((previous) => (previous?.conversationId === conversationId ? { ...previous, olderLoading: true, notice: undefined } : previous));
    fetchMessagePage({ token, conversationId, before })
      .then((page) => {
        setState((previous) => previous?.conversationId === conversationId
          ? { ...previous, messages: mergeOlderMessages(previous.messages, page.messages.map(toChatMessage)), nextCursor: page.nextCursor, olderLoading: false }
          : previous);
      })
      .catch((failure: unknown) => {
        if (isUnauthorizedError(failure)) void expireSession();
        setState((previous) => previous?.conversationId === conversationId
          ? { ...previous, olderLoading: false, notice: loadFailureNotice(failure) }
          : previous);
      });
  }, [token, conversationId, current, expireSession]);

  const retry = useCallback(() => {
    setState(null);
    setAttempt((value) => value + 1);
  }, []);

  const updateMessage = useCallback((id: string, update: (message: ChatMessage) => ChatMessage) => {
    setState((previous) => previous ? { ...previous, messages: updateMessageById(previous.messages, id, update) } : previous);
  }, []);

  if (!token) {
    return { status: "failed" as const, messages: [], nextCursor: undefined, notice: SIGN_IN_TO_VIEW, olderLoading: false, loadOlder, retry, updateMessage };
  }
  return {
    status: current?.status ?? ("loading" as const),
    messages: current?.messages ?? [],
    nextCursor: current?.nextCursor,
    notice: current?.notice,
    olderLoading: current?.olderLoading ?? false,
    loadOlder,
    retry,
    updateMessage
  };
}
