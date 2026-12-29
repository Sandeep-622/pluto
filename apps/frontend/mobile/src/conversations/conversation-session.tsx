import { useEffect, useLayoutEffect } from "react";
import { AppState } from "react-native";
import { useSession } from "@/session/session-context";
import { conversationStore } from ".";

// Keeps the store on the current session, saves when the app leaves the screen and refreshes when it returns.
export function ConversationSession() {
  const { token, user } = useSession();
  const email = user?.email;

  useLayoutEffect(() => {
    conversationStore.setSession(token && email ? { token, email } : null);
  }, [token, email]);

  useEffect(() => {
    let away = false;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        away = true;
        conversationStore.saveNow();
      } else if (state === "active" && away) {
        away = false;
        conversationStore.refresh();
      }
    });
    return () => subscription.remove();
  }, []);

  return null;
}
