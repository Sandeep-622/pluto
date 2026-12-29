import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import { AppState } from "react-native";
import { isAuthSessionValid, msUntilSessionRefresh, parseGoogleCredential, type AuthSession } from "@pluto/shared/auth";
import { setUnauthorizedListener } from "@/api/configure";
import { identity } from "@/auth/identity";
import type { IdentityProvider } from "@/auth/identity-provider";
import { renewedSession } from "@/auth/sign-in-rules";
import { initialSessionState, sessionReducer, type SessionStatus } from "@/auth/session-state";
import { clearStoredSession, loadStoredSession, saveStoredSession } from "@/session/token-store";
import { clearUserStore, userStore } from "@/storage/local-store";

const renewalRetryMs = 30_000;
const ownerKey = "owner";

// A session can end without signing out. If someone else signs in next, the previous person's chats must not be there.
function claimUserStore(email: string): void {
  if (userStore.get(ownerKey) !== email) clearUserStore();
  userStore.set(ownerKey, email);
}

export type { SessionStatus };
export type SessionUser = { email: string; name?: string; picture?: string };

export type SessionValue = {
  status: SessionStatus;
  user: SessionUser | null;
  // ID token sent as `Authorization: Bearer`. Null unless signed in.
  token: string | null;
  signIn: (getIdToken?: IdentityProvider["signIn"]) => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);
const SessionNoticeContext = createContext<string | null>(null);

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
    void loadStoredSession()
      .then(async ({ session: stored, expired }) => {
        if (stored || !expired) return stored;
        const renewed = await renewedSession(expired, identity, () => true);
        if (renewed) await saveStoredSession(renewed).catch(() => undefined);
        else await clearStoredSession();
        return renewed;
      })
      .then((restored) => {
        if (active) dispatch({ type: "restored", session: restored });
      });
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (getIdToken = identity.signIn) => {
    const idToken = await getIdToken();
    if (idToken === null) return;
    const next = parseGoogleCredential(idToken);
    await saveStoredSession(next);
    claimUserStore(next.email);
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
    clearUserStore();
    dispatch({ type: "signedOut" });
    await identity.signOut();
  }, []);

  // Any API call answered with 401 ends the session. An answer to an older token must not end a renewed one.
  useEffect(() => {
    setUnauthorizedListener((token) => {
      if (token === session?.token) void expireSession();
    });
    return () => setUnauthorizedListener(null);
  }, [session, expireSession]);

  const renewing = useRef(false);
  const justOpened = useRef(false);

  // Runs until the token is renewed or really expires, so a renewal that fails offline does not end a working session.
  const renew = useCallback(
    async (previous: AuthSession) => {
      if (renewing.current) return;
      renewing.current = true;
      const startedAt = generation.current;
      try {
        const renewed = await renewedSession(previous, identity, () => justOpened.current);
        if (generation.current !== startedAt) return;
        if (!renewed) {
          if (!isAuthSessionValid(previous)) await expireSession();
          return;
        }
        await saveStoredSession(renewed).catch(() => undefined);
        // The session may have ended while the write was in flight. Undo the write so it cannot bring the session back.
        if (generation.current !== startedAt) return void (await clearStoredSession());
        dispatch({ type: "signedIn", session: renewed });
      } finally {
        renewing.current = false;
        justOpened.current = false;
      }
    },
    [expireSession]
  );

  useEffect(() => {
    if (!session) return;
    let retry: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      void renew(session);
      retry ??= setInterval(() => void renew(session), renewalRetryMs);
    };
    const timer = setTimeout(start, msUntilSessionRefresh(session) ?? 0);
    // Timers do not run while the phone sleeps, so the check is repeated when the app comes back.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" || msUntilSessionRefresh(session) !== 0) return;
      // Set even when the timer has already started this renewal, which happens when both run as the phone wakes.
      justOpened.current = true;
      start();
    });
    return () => {
      clearTimeout(timer);
      clearInterval(retry);
      subscription.remove();
    };
  }, [session, renew]);

  const value = useMemo<SessionValue>(
    () => ({
      status: state.status,
      user: session ? userOf(session) : null,
      token: session?.token ?? null,
      signIn,
      signOut
    }),
    [state.status, session, signIn, signOut]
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
