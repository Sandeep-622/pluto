import { msUntilSessionRefresh, parseGoogleCredential, type AuthSession } from "@pluto/shared/auth";

const genericFailure = "Could not complete Google sign-in. Try again.";

// Thrown when Google Play services is missing or too old, so the sign-in screen can say what to fix.
export class PlayServicesUnavailableError extends Error {
  constructor() {
    super("Update Google Play services and try again.");
    this.name = "PlayServicesUnavailableError";
  }
}

// The only copy shown for a failed sign-in. Library and token errors are never displayed because they can carry internal detail.
export function signInFailureMessage(error: unknown): string {
  return error instanceof PlayServicesUnavailableError ? error.message : genericFailure;
}

// A renewed token must belong to the same Google account and keep more than the refresh lead time. Otherwise the refresh timer would fire again straight away.
export function sessionForRenewal(previous: AuthSession, idToken: string | null, nowMs = Date.now()): AuthSession {
  if (!idToken) throw new Error("Google returned no session.");
  const renewed = parseGoogleCredential(idToken, nowMs);
  if (renewed.email !== previous.email) throw new Error("Google renewed a different account.");
  if (msUntilSessionRefresh(renewed, nowMs) === 0) throw new Error("Google returned a session that expires too soon.");
  return renewed;
}
