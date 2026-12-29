import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import { msUntilSessionRefresh, parseGoogleCredential, type AuthSession } from "@pluto/shared/auth";
import { requestGoogleIdToken, signOutOfGoogle, silentGoogleIdToken } from "@/auth/google-sign-in";
import { sessionForRenewal } from "@/auth/sign-in-rules";
import { initialSessionState, sessionReducer, type SessionStatus } from "@/auth/session-state";
import { clearStoredSession, loadStoredSession, saveStoredSession } from "@/session/token-store";

export type { SessionStatus };
export type SessionUser = { email: string; name?: string; picture?: string };

export type SessionValue = {
  status: SessionStatus;
  user: SessionUser | null;
  // Google ID token sent as `Authorization: Bearer`. Null unless signed in.
  token: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  // Call when the API answers 401. Clears the session and returns the user to sign-in.
  expireSession: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);
const SessionNoticeContext = createContext<string | null>(null);

// Resolves to the renewed session, or null when Google cannot renew it. Never throws.
async function silentRenewal(previous: AuthSession): Promise<AuthSession | null> {
  try {
    return sessionForRenewal(previous, await silentGoogleIdToken());
  } catch {
    return null;
  }
}

function userOf(session: AuthSession): SessionUser {
  return { email: session.email, name: session.name, picture: session.picture };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(sessionReducer, initialSessionState);
  const { session } = state;
  // Bumped whenever a session ends, so a renewal that is still in flight cannot revive it.
  const generation = useRef(0);

  useEffect(() => {
    let active = true;
    void loadStoredSession().then((restored) => {
      if (active) dispatch({ type: "restored", session: restored });
    });
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async () => {
    const idToken = await requestGoogleIdToken();
    if (idToken === null) return;
    const next = parseGoogleCredential(idToken);
    await saveStoredSession(next);
    dispatch({ type: "signedIn", session: next });
  }, []);

  const expireSession = useCallback(async () => {
    generation.current += 1;
    await clearStoredSession();
    dispatch({ type: "expired" });
  }, []);

  const signOut = useCallback(async () => {
    generation.current += 1;
    await clearStoredSession();
    dispatch({ type: "signedOut" });
    await signOutOfGoogle();
  }, []);

  const renew = useCallback(
    async (previous: AuthSession, startedAt: number) => {
      const renewed = await silentRenewal(previous);
      if (generation.current !== startedAt) return;
      if (!renewed) return expireSession();
      try {
        await saveStoredSession(renewed);
      } catch {
        return expireSession();
      }
      // The session may have ended while the write was in flight. Undo the write so it cannot bring the session back.
      if (generation.current !== startedAt) return clearStoredSession();
      dispatch({ type: "signedIn", session: renewed });
    },
    [expireSession]
  );

  useEffect(() => {
    if (!session) return;
    const startedAt = generation.current;
    const timer = setTimeout(() => void renew(session, startedAt), msUntilSessionRefresh(session) ?? 0);
    return () => clearTimeout(timer);
  }, [session, renew]);

  const value = useMemo<SessionValue>(
    () => ({
      status: state.status,
      user: session ? userOf(session) : null,
      token: session?.token ?? null,
      signIn,
      signOut,
      expireSession
    }),
    [state.status, session, signIn, signOut, expireSession]
  );

  return (
    <SessionContext.Provider value={value}>
      <SessionNoticeContext.Provider value={state.notice}>{children}</SessionNoticeContext.Provider>
    </SessionContext.Provider>
  );
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider.");
  return value;
}

// Message to show on the sign-in screen when the last session ended on its own, otherwise null.
export function useSessionNotice(): string | null {
  return useContext(SessionNoticeContext);
}
