import type { AuthSession } from "@pluto/shared/auth";

export type SessionStatus = "loading" | "signedOut" | "signedIn";

export type SessionState = {
  status: SessionStatus;
  session: AuthSession | null;
  // Set when an active session ended on its own (renewal failed, or the API rejected it).
  notice: string | null;
};

export type SessionAction =
  | { type: "restored"; session: AuthSession | null }
  | { type: "signedIn"; session: AuthSession }
  | { type: "signedOut" }
  | { type: "expired" };

const sessionEndedNotice = "Your session ended. Sign in again.";
const signedOut: SessionState = { status: "signedOut", session: null, notice: null };

export const initialSessionState: SessionState = { status: "loading", session: null, notice: null };

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "restored":
      return action.session ? { status: "signedIn", session: action.session, notice: null } : signedOut;
    case "signedIn":
      return { status: "signedIn", session: action.session, notice: null };
    case "signedOut":
      return signedOut;
    case "expired":
      // Only an active session can expire. A late 401 after sign-out must not show the notice.
      return state.session ? { status: "signedOut", session: null, notice: sessionEndedNotice } : state;
  }
}
