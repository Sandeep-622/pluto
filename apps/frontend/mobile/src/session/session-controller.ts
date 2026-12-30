import { isAuthSessionValid, msUntilSessionRefresh, parseGoogleCredential, type AuthSession } from "@pluto/shared/auth";
import type { IdentityProvider } from "../auth/identity-provider";
import { renewedSession, SignInError } from "../auth/sign-in-rules";
import { initialSessionState, sessionReducer, type SessionAction, type SessionState } from "../auth/session-state";

const renewalRetryMs = 30_000;

export const notices = {
  notErased: "You are signed out, but some saved chats could not be erased from this phone. Sign in and out again to erase them.",
  notSignedOut: "This phone could not finish signing you out. Sign in and out again before someone else uses it."
};

// "signedOut" is the person's own choice, which also erases their data. "ended" keeps it for when they sign in again.
export type EndReason = "signedOut" | "ended";

export type StoredSession = {
  session: AuthSession | null;
  // Set when the saved token has expired but its account can still be renewed silently.
  expired: AuthSession | null;
  // The person signed out, and no one has signed in since.
  signedOut: boolean;
};

type SessionParts = {
  identity: Pick<IdentityProvider, "signIn" | "renew" | "resume" | "signOut">;
  credentials: {
    load: () => Promise<StoredSession>;
    save: (session: AuthSession) => Promise<void>;
    // Must record the end before it returns. Resolves to whether the stored session can no longer come back.
    clear: (reason: EndReason) => Promise<boolean>;
  };
  userData: {
    // Makes this person the owner of the data on the phone, erasing anyone else's first. False when that failed.
    claim: (owner: string) => boolean;
    erase: () => boolean;
  };
};

export type SessionController = ReturnType<typeof createSessionController>;

/*
 * The signed-in session: restoring, signing in and out, and renewal.
 *
 * Every step that waits remembers `turn` first and gives up if it has changed. Signing in and ending a session change it at
 * once, before they wait for anything, so an older step can never bring a session back or replace a newer one.
 * A session is shown only after its person has claimed the data on the phone.
 */
export function createSessionController({ identity, credentials, userData }: SessionParts) {
  let state: SessionState = initialSessionState;
  const listeners = new Set<() => void>();
  let turn = 0;
  let renewal: { turn: number; done: Promise<void> } | null = null;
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
    if (state.session) timer = setTimeout(startRenewing, msUntilSessionRefresh(state.session) ?? 0);
  }

  function startRenewing(): void {
    void renew();
    retry ??= setInterval(() => void renew(), renewalRetryMs);
  }

  const canClaim = (session: AuthSession) => userData.claim(session.email);

  async function restore(): Promise<void> {
    const startedAt = turn;
    const stored = await credentials.load();
    if (turn !== startedAt) return;
    // Finishes a sign-out that could not erase everything.
    if (stored.signedOut) userData.erase();
    let session = stored.session;
    if (!session && stored.expired) {
      session = await renewedSession(stored.expired, identity, () => turn === startedAt);
      if (turn !== startedAt) return;
      if (!session) void credentials.clear("ended");
    }
    if (session && !canClaim(session)) return dispatch({ type: "signedOut", notice: new SignInError("storage").message });
    if (session && session !== stored.session) {
      await credentials.save(session).catch(() => undefined);
      if (turn !== startedAt) return;
    }
    dispatch({ type: "restored", session });
  }

  async function signIn(getIdToken = identity.signIn): Promise<void> {
    const askedAt = turn;
    const idToken = await getIdToken();
    if (idToken === null || turn !== askedAt) return;
    const session = parseGoogleCredential(idToken);
    const startedAt = ++turn;
    try {
      if (!canClaim(session)) throw new SignInError("storage");
      await credentials.save(session).catch(() => { throw new SignInError("storage"); });
    } catch (error) {
      // The launch check gave way to this sign-in, so nothing else would leave the loading screen.
      if (turn === startedAt && state.status === "loading") dispatch({ type: "signedOut" });
      throw error;
    }
    if (turn === startedAt) dispatch({ type: "signedIn", session });
  }

  // The session ended on its own. The person's data stays for when they sign in again.
  function expire(notice?: string): void {
    if (!state.session) return;
    turn += 1;
    void credentials.clear("ended");
    dispatch({ type: "expired", notice });
  }

  async function signOut(): Promise<void> {
    const startedAt = ++turn;
    const cleared = credentials.clear("signedOut");
    const erased = userData.erase();
    dispatch({ type: "signedOut", notice: erased ? undefined : notices.notErased });
    if (!(await cleared) && turn === startedAt) dispatch({ type: "signedOut", notice: notices.notSignedOut });
    await identity.signOut();
  }

  // Runs until the token is renewed or really expires, so a renewal that fails offline does not end a working session.
  function renew(): Promise<void> {
    const { session } = state;
    if (!session) return Promise.resolve();
    if (renewal?.turn === turn) return renewal.done;
    const current = { turn, done: Promise.resolve() };
    renewal = current;
    current.done = renewOnce(session).finally(() => {
      if (renewal !== current) return;
      renewal = null;
      justOpened = false;
    });
    return current.done;
  }

  async function renewOnce(previous: AuthSession): Promise<void> {
    const startedAt = turn;
    const renewed = await renewedSession(previous, identity, () => justOpened && turn === startedAt);
    if (turn !== startedAt) return;
    const claimed = renewed !== null && canClaim(renewed);
    if (!claimed) {
      if (!isAuthSessionValid(previous)) expire(renewed ? new SignInError("storage").message : undefined);
      return;
    }
    await credentials.save(renewed).catch(() => undefined);
    if (turn === startedAt) dispatch({ type: "signedIn", session: renewed });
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
      if (msUntilSessionRefresh(state.session) !== 0) return;
      // Set even when the timer has already started this renewal, which happens when both run as the phone wakes.
      justOpened = true;
      startRenewing();
    },
    // The API refused this token. An answer to an older token must not end a renewed session, and a token that is due for
    // renewal gets that chance first: features send requests as the app opens, before the renewal is through.
    async rejected(token: string): Promise<void> {
      if (token !== state.session?.token) return;
      if (msUntilSessionRefresh(state.session) === 0) await renew();
      if (token === state.session?.token) expire();
    }
  };
}
