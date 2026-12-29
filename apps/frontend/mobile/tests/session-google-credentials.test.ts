import { describe, expect, it, vi } from "vitest";
import {
  outcomeOf,
  resumeWithCredentials,
  signInWithCredentials,
  type CredentialFailure,
  type CredentialResult,
  type CredentialStyle
} from "../src/auth/google-credentials";
import { SignInError } from "../src/auth/sign-in-rules";

const clientId = "web.apps.googleusercontent.com";
const fail = (failure: CredentialFailure["failure"], message = "", online = true): CredentialFailure => ({ failure, message, online });

function fakeGoogle(answers: Partial<Record<CredentialStyle, CredentialResult>>) {
  const getIdToken = vi.fn(async (_clientId: string, style: CredentialStyle): Promise<CredentialResult> => {
    const answer = answers[style];
    if (!answer) throw new Error(`Unexpected ${style} request.`);
    return answer;
  });
  return { getIdToken, clear: vi.fn(async () => undefined) };
}

const problemOf = (promise: Promise<unknown>) =>
  promise.then(() => "none", (error: unknown) => (error instanceof SignInError ? error.problem : "generic"));

describe("outcomeOf", () => {
  it.each([
    [fail("cancelled", "activity is cancelled by the user."), "cancelled"],
    [fail("cancelled", "[16] Account reauth failed."), "accountRejected"],
    [fail("cancelled", "Too many canceled sign-in prompts."), "unknown"],
    [fail("unknown", "[28444] Developer console is not set up correctly."), "notConfigured"],
    [fail("unknown", "10: Caller not whitelisted to call this API."), "notConfigured"],
    [fail("noCredential", "No credentials available"), "noAccount"],
    [fail("unavailable", "no provider dependencies found"), "playServices"],
    [fail("unknown", "110: something else"), "unknown"],
    [fail("cancelled", "activity is cancelled by the user.", false), "offline"]
  ])("reads %j as %s", (failure, outcome) => {
    expect(outcomeOf(failure)).toBe(outcome);
  });
});

describe("signInWithCredentials", () => {
  it("uses the bottom sheet alone when it returns a token", async () => {
    const google = fakeGoogle({ sheet: { idToken: "token" } });
    expect(await signInWithCredentials(google, clientId)).toBe("token");
    expect(google.getIdToken.mock.calls).toEqual([[clientId, "sheet"]]);
  });

  it("stops quietly when the person closes the sheet", async () => {
    const google = fakeGoogle({ sheet: fail("cancelled") });
    expect(await signInWithCredentials(google, clientId)).toBeNull();
    expect(google.getIdToken).toHaveBeenCalledTimes(1);
  });

  it("opens the full dialog when the sheet has nothing to offer or is blocked", async () => {
    for (const sheet of [fail("noCredential"), fail("unknown"), fail("cancelled", "temporarily blocked")]) {
      expect(await signInWithCredentials(fakeGoogle({ sheet, button: { idToken: "token" } }), clientId)).toBe("token");
    }
  });

  it("explains what to do when there was no account and the dialog was closed", async () => {
    const google = fakeGoogle({ sheet: fail("noCredential"), button: fail("cancelled") });
    expect(await problemOf(signInWithCredentials(google, clientId))).toBe("noAccount");
  });

  it("stops quietly when the dialog is closed for any other reason", async () => {
    expect(await signInWithCredentials(fakeGoogle({ sheet: fail("unknown"), button: fail("cancelled") }), clientId)).toBeNull();
  });

  it("forgets the old account before retrying a rejected one", async () => {
    const google = fakeGoogle({ sheet: fail("cancelled", "[16] Account reauth failed."), button: fail("cancelled", "[16] Account reauth failed.") });
    expect(await problemOf(signInWithCredentials(google, clientId))).toBe("accountRejected");
    expect(google.clear).toHaveBeenCalledTimes(1);
  });

  it("does not open the dialog when it could not work either", async () => {
    expect(await problemOf(signInWithCredentials(fakeGoogle({ sheet: fail("unknown", "", false) }), clientId))).toBe("offline");
    expect(await problemOf(signInWithCredentials(fakeGoogle({ sheet: fail("unknown", "[28444]") }), clientId))).toBe("notConfigured");
    expect(await problemOf(signInWithCredentials(fakeGoogle({ sheet: fail("unavailable") }), clientId))).toBe("playServices");
  });

  it("never passes on Google's own text", async () => {
    const google = fakeGoogle({ sheet: fail("unknown"), button: fail("unknown", "secret detail") });
    await expect(signInWithCredentials(google, clientId)).rejects.toThrow("Google sign-in failed.");
  });
});

describe("resumeWithCredentials", () => {
  it("asks only for accounts that already use Medeula, and never opens the dialog", async () => {
    const google = fakeGoogle({ returning: fail("noCredential") });
    expect(await resumeWithCredentials(google, clientId)).toBeNull();
    expect(google.getIdToken.mock.calls).toEqual([[clientId, "returning"]]);
  });
});
