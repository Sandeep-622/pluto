import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { AppState } from "react-native";
import type { AuthSession } from "@pluto/shared/auth";
import { setUnauthorizedListener } from "@/api/configure";
import { identity } from "@/auth/identity";
import type { SessionStatus } from "@/auth/session-state";
import { createSessionController, type SessionController } from "@/session/session-controller";
import { clearStoredSession, loadStoredSession, saveStoredSession } from "@/session/token-store";
import { claimUserStore, clearUserStore } from "@/storage/local-store";

export type { SessionStatus };
export type SessionUser = { email: string; name?: string; picture?: string };

export type SessionValue = {
  status: SessionStatus;
  user: SessionUser | null;
  // ID token sent as `Authorization: Bearer`. Null unless signed in.
  token: string | null;
  signIn: SessionController["signIn"];
  signOut: SessionController["signOut"];
};

const controller = createSessionController({
  identity,
  credentials: { load: loadStoredSession, save: saveStoredSession, clear: clearStoredSession },
  userData: { claim: claimUserStore, erase: clearUserStore }
});

const SessionContext = createContext<SessionValue | null>(null);
const SessionNoticeContext = createContext<string | null>(null);

function userOf(session: AuthSession): SessionUser {
  return { email: session.email, name: session.name, picture: session.picture };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const { status, session, notice } = useSyncExternalStore(controller.subscribe, controller.getState);

  useEffect(() => {
    void controller.restore();
    // The session listens for 401 answers, so a rejected token ends it whichever feature sent the request.
    setUnauthorizedListener((token) => void controller.rejected(token));
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") controller.opened();
    });
    return () => {
      setUnauthorizedListener(null);
      subscription.remove();
    };
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      status,
      user: session ? userOf(session) : null,
      token: session?.token ?? null,
      signIn: controller.signIn,
      signOut: controller.signOut
    }),
    [status, session]
  );

  return (
    <SessionContext.Provider value={value}>
      <SessionNoticeContext.Provider value={notice}>{children}</SessionNoticeContext.Provider>
    </SessionContext.Provider>
  );
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider.");
  return value;
}

// Message to show on the sign-in screen when the last session ended on its own or could not end cleanly, otherwise null.
export function useSessionNotice(): string | null {
  return useContext(SessionNoticeContext);
}
