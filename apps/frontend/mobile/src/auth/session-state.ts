import type { AuthSession } from "@pluto/shared/auth";

export type SessionStatus = "loading" | "signedOut" | "signedIn";

export type SessionState = {
  status: SessionStatus;
  session: AuthSession | null;
  // Why there is no session, when the person did not simply sign out.
  notice: string | null;
};

export type SessionAction =
  | { type: "restored"; session: AuthSession | null }
  | { type: "signedIn"; session: AuthSession }
  | { type: "signedOut"; notice?: string }
  | { type: "expired"; notice?: string };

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
      return { ...signedOut, notice: action.notice ?? null };
    case "expired":
      // Only an active session can expire. A late 401 after sign-out must not show the notice.
      return state.session ? { status: "signedOut", session: null, notice: action.notice ?? sessionEndedNotice } : state;
  }
}
