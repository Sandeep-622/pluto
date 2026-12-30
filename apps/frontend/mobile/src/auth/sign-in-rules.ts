import { isAuthSessionValid, msUntilSessionRefresh, parseGoogleCredential, type AuthSession } from "@pluto/shared/auth";
import type { IdentityProvider } from "./identity-provider";

const messages = {
  noAccount: "No Google account was chosen. If this phone has none, add one in its Settings, then try again.",
  offline: "You are offline. Connect to the internet and try again.",
  notConfigured: "Google sign-in is not set up for this version of Medeula. Install the latest version, or contact Medeula if this continues.",
  playServices: "Update Google Play services and try again.",
  accountRejected: "Google could not confirm this account. Sign in to it again in your phone's Settings, or choose another account.",
  storage: "Medeula could not open its storage on this phone, so you are not signed in. Restart the app and try again."
} as const;
const genericFailure = "Could not complete Google sign-in. Try again.";

export type SignInProblem = keyof typeof messages;

// A sign-in failure with a known cause, so the sign-in screen can say what to do.
export class SignInError extends Error {
  readonly problem: SignInProblem;

  constructor(problem: SignInProblem) {
    super(messages[problem]);
    this.problem = problem;
    this.name = "SignInError";
  }
}

// The only copy shown for a failed sign-in. Library and token errors are never displayed because they can carry internal detail.
export function signInFailureMessage(error: unknown): string {
  return error instanceof SignInError ? error.message : genericFailure;
}

// A renewed token must belong to the same Google account and keep more than the refresh lead time. Otherwise the refresh timer would fire again straight away.
export function sessionForRenewal(previous: AuthSession, idToken: string | null, nowMs = Date.now()): AuthSession {
  if (!idToken) throw new Error("Google returned no session.");
  const renewed = parseGoogleCredential(idToken, nowMs);
  if (renewed.email !== previous.email) throw new Error("Google renewed a different account.");
  if (msUntilSessionRefresh(renewed, nowMs) === 0) throw new Error("Google returned a session that expires too soon.");
  return renewed;
}

// Resolves to the renewed session, or null when it cannot be renewed. Never throws. Google's sheet can appear only for a
// session that has already ended, and only when `justOpened` says that the person has just opened the app.
export async function renewedSession(
  previous: AuthSession,
  identity: Pick<IdentityProvider, "renew" | "resume">,
  justOpened: () => boolean
): Promise<AuthSession | null> {
  const attempt = async (source: () => Promise<string | null>) => {
    try {
      return sessionForRenewal(previous, await source());
    } catch {
      return null;
    }
  };
  const silent = await attempt(() => identity.renew(previous.email));
  if (silent || isAuthSessionValid(previous) || !justOpened()) return silent;
  return attempt(identity.resume);
}
