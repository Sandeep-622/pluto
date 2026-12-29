import { isAuthSessionValid, msUntilSessionRefresh, parseGoogleCredential, type AuthSession } from "@pluto/shared/auth";
import type { IdentityProvider } from "../auth/identity-provider";
import { renewedSession } from "../auth/sign-in-rules";
import { initialSessionState, sessionReducer, type SessionAction, type SessionState } from "../auth/session-state";

const renewalRetryMs = 30_000;

export type StoredSession = {
  session: AuthSession | null;
  // Set when the saved token has expired but its account can still be renewed silently.
  expired: AuthSession | null;
};

type SessionParts = {
  identity: Pick<IdentityProvider, "signIn" | "renew" | "resume" | "signOut">;
  credentials: {
    load: () => Promise<StoredSession>;
    save: (session: AuthSession) => Promise<void>;
    clear: () => Promise<unknown>;
  };
  userData: {
    claim: (owner: string) => boolean;
    erase: () => boolean;
  };
};

export type SessionController = ReturnType<typeof createSessionController>;

export function createSessionController({ identity, credentials, userData }: SessionParts) {
  let state: SessionState = initialSessionState;
  const listeners = new Set<() => void>();
  // Bumped whenever a session ends, so a renewal that is still in flight cannot revive it.
  let generation = 0;
  let renewing = false;
  let justOpened = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setInterval> | undefined;

  function dispatch(action: SessionAction): void {
    const { session } = state;
    state = sessionReducer(state, action);
    if (state.session !== session) schedule();
    listeners.forEach((notify) => notify());
  }

  function schedule(): void {
    clearTimeout(timer);
    clearInterval(retry);
    retry = undefined;
    const { session } = state;
    if (session) timer = setTimeout(() => start(session), msUntilSessionRefresh(session) ?? 0);
  }

  function start(session: AuthSession): void {
    void renew(session);
    retry ??= setInterval(() => void renew(session), renewalRetryMs);
  }

  async function restore(): Promise<void> {
    const { session: stored, expired } = await credentials.load();
    let session = stored;
    if (!session && expired) {
      session = await renewedSession(expired, identity, () => true);
      if (session) await credentials.save(session).catch(() => undefined);
      else await credentials.clear();
    }
    dispatch({ type: "restored", session });
  }

  async function signIn(getIdToken = identity.signIn): Promise<void> {
    const idToken = await getIdToken();
    if (idToken === null) return;
    const next = parseGoogleCredential(idToken);
    await credentials.save(next);
    userData.claim(next.email);
    dispatch({ type: "signedIn", session: next });
  }

  async function expire(): Promise<void> {
    generation += 1;
    await credentials.clear();
    dispatch({ type: "expired" });
  }

  async function signOut(): Promise<void> {
    generation += 1;
    await credentials.clear();
    userData.erase();
    dispatch({ type: "signedOut" });
    await identity.signOut();
  }

  // Runs until the token is renewed or really expires, so a renewal that fails offline does not end a working session.
  async function renew(previous: AuthSession): Promise<void> {
    if (renewing) return;
    renewing = true;
    const startedAt = generation;
    try {
      const renewed = await renewedSession(previous, identity, () => justOpened);
      if (generation !== startedAt) return;
      if (!renewed) {
        if (!isAuthSessionValid(previous)) await expire();
        return;
      }
      await credentials.save(renewed).catch(() => undefined);
      if (generation !== startedAt) return void (await credentials.clear());
      dispatch({ type: "signedIn", session: renewed });
    } finally {
      renewing = false;
      justOpened = false;
    }
  }

  return {
    getState: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    restore,
    signIn,
    signOut,
    // Timers do not run while the phone sleeps, so the check is repeated when the app comes back.
    opened(): void {
      const { session } = state;
      if (!session || msUntilSessionRefresh(session) !== 0) return;
      justOpened = true;
      start(session);
    },
    // An answer to an older token must not end a renewed session.
    async rejected(token: string): Promise<void> {
      if (token === state.session?.token) await expire();
    }
  };
}
