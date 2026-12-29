import { describe, expect, it } from "vitest";
import type { AuthSession } from "@pluto/shared/auth";
import { initialSessionState, sessionReducer } from "../src/auth/session-state";

const session: AuthSession = { token: "id-token", email: "reader@example.com", exp: 1_900_000_000 };

describe("session reducer", () => {
  it("starts loading with no session and no notice", () => {
    expect(initialSessionState).toEqual({ status: "loading", session: null, notice: null });
  });

  it("signs in from a restored session and signs out when no session is valid", () => {
    expect(sessionReducer(initialSessionState, { type: "restored", session })).toEqual({
      status: "signedIn",
      session,
      notice: null
    });
    expect(sessionReducer(initialSessionState, { type: "restored", session: null })).toEqual({
      status: "signedOut",
      session: null,
      notice: null
    });
  });

  it("shows the session-ended notice when an active session expires, and clears it on the next sign-in", () => {
    const signedIn = sessionReducer(initialSessionState, { type: "restored", session });
    const expired = sessionReducer(signedIn, { type: "expired" });
    expect(expired).toEqual({ status: "signedOut", session: null, notice: "Your session ended. Sign in again." });
    expect(sessionReducer(expired, { type: "signedIn", session })).toEqual({
      status: "signedIn",
      session,
      notice: null
    });
  });

  it("does not show the notice for a late expiry after the user has signed out", () => {
    const signedOut = sessionReducer(sessionReducer(initialSessionState, { type: "restored", session }), {
      type: "signedOut"
    });
    expect(sessionReducer(signedOut, { type: "expired" })).toEqual(signedOut);
    expect(signedOut.notice).toBeNull();
  });
});
