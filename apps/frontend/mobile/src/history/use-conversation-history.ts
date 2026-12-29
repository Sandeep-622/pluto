import type { ConversationSummary } from "@pluto/shared/contract";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, isUnauthorizedError } from "@/api/client";
import { deleteConversation, listConversations, renameConversation } from "@/api/conversations";
import { restoreItem, retitleItem, withoutItem } from "@/history/conversation-list";
import { buildHistorySections, type HistorySection } from "@/history/conversation-view";
import { failureMessage, goneMessage } from "@/history/history-messages";
import { useSession } from "@/session/session-context";

export type HistoryPhase = "loading" | "ready" | "unavailable" | "error";

type LoadOutcome =
  | { kind: "loaded"; available: boolean; conversations: ConversationSummary[]; loadedAt: number }
  | { kind: "expired" }
  | { kind: "failed"; message: string };

function statusOf(error: unknown): number | undefined {
  return error instanceof ApiError ? error.status : undefined;
}

// Returns the outcome instead of setting state, so the hook decides when to apply it.
async function loadList(token: string | null, signal?: AbortSignal): Promise<LoadOutcome> {
  if (!token) return { kind: "expired" };
  try {
    const result = await listConversations(token, signal);
    return { kind: "loaded", available: result.available, conversations: result.conversations, loadedAt: Date.now() };
  } catch (error) {
    if (isUnauthorizedError(error)) return { kind: "expired" };
    return { kind: "failed", message: failureMessage("load", statusOf(error)) };
  }
}

/** Loads the viewer's conversations and applies rename and delete, following the rules the web app uses. */
export function useConversationHistory() {
  const { token, expireSession } = useSession();
  // A ref keeps the latest session callback without re-running the load effect on every render.
  const expireRef = useRef(expireSession);
  useEffect(() => {
    expireRef.current = expireSession;
  }, [expireSession]);
  const expire = useCallback(() => {
    void expireRef.current();
  }, []);

  const [phase, setPhase] = useState<HistoryPhase>("loading");
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [notice, setNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const applyLoad = useCallback(
    (outcome: LoadOutcome) => {
      if (outcome.kind === "expired") {
        expire();
        return;
      }
      if (outcome.kind === "failed") {
        setNotice(outcome.message);
        // A failed refresh keeps the rows already on screen. A failed first load shows the error state.
        setPhase((current) => (current === "ready" ? current : "error"));
        return;
      }
      setItems(outcome.conversations);
      setNow(outcome.loadedAt);
      setNotice("");
      setPhase(outcome.available ? "ready" : "unavailable");
    },
    [expire]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadList(token, controller.signal).then((outcome) => {
      if (!controller.signal.aborted) applyLoad(outcome);
    });
    return () => controller.abort();
  }, [token, applyLoad]);

  const reload = useCallback(async () => {
    applyLoad(await loadList(token));
  }, [token, applyLoad]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  const retry = useCallback(() => {
    setPhase("loading");
    void reload();
  }, [reload]);

  // Returns an inline error for the rename form, or undefined when the form can close.
  const rename = useCallback(
    async (id: string, title: string): Promise<string | undefined> => {
      if (!token) {
        expire();
        return undefined;
      }
      try {
        const updated = await renameConversation(token, id, title);
        setItems((current) => retitleItem(current, id, updated.title));
        return undefined;
      } catch (error) {
        if (isUnauthorizedError(error)) {
          expire();
          return undefined;
        }
        if (statusOf(error) === 404) {
          setItems((current) => withoutItem(current, id));
          setNotice(goneMessage);
          return undefined;
        }
        return failureMessage("rename", statusOf(error));
      }
    },
    [token, expire]
  );

  const remove = useCallback(
    async (id: string) => {
      if (!token) {
        expire();
        return;
      }
      const removed = items.find((item) => item.id === id);
      if (!removed) return;
      // Optimistic: the row leaves at once and comes back if the server refuses the delete.
      setItems((current) => withoutItem(current, id));
      try {
        await deleteConversation(token, id);
      } catch (error) {
        if (isUnauthorizedError(error)) {
          expire();
          return;
        }
        // 404 means the chat is already gone on the server, so the removal stands.
        if (statusOf(error) === 404) return;
        setItems((current) => restoreItem(current, removed));
        setNotice(failureMessage(removed.type === "group" ? "leave" : "delete", statusOf(error)));
      }
    },
    [token, items, expire]
  );

  const sections: HistorySection[] = useMemo(() => buildHistorySections(items, now), [items, now]);

  return { phase, sections, notice, refreshing, refresh, retry, rename, remove };
}
