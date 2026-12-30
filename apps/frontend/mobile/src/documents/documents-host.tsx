import { useEffect, useLayoutEffect } from "react";
import { AppState } from "react-native";
import { useSession } from "@/session/session-context";
import { documentChat } from "./runtime";

export function DocumentsHost() {
  const { token } = useSession();
  useLayoutEffect(() => documentChat.setToken(token), [token]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      // "inactive" also happens under a system sheet, such as the photo picker.
      if (state !== "inactive") documentChat.setPaused(state === "background");
    });
    return () => {
      subscription.remove();
      documentChat.setPaused(false);
      documentChat.setToken(null);
    };
  }, []);

  return null;
}
