import { describe, expect, it } from "vitest";
import type { AuthSession } from "@pluto/shared/auth";
import {
  PlayServicesUnavailableError,
  sessionForRenewal,
  signInFailureMessage
} from "../src/auth/sign-in-rules";

const now = 1_700_000_000_000;
const nowSeconds = Math.floor(now / 1000);
const genericFailure = "Could not complete Google sign-in. Try again.";

function makeJwt(payload: Record<string, unknown>) {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.signature`;
}

const previous: AuthSession = { token: "old-token", email: "reader@example.com", exp: nowSeconds + 600 };

describe("sessionForRenewal", () => {
  it("accepts a fresh token for the same account", () => {
    const idToken = makeJwt({ email: "reader@example.com", name: "Reader", exp: nowSeconds + 3600 });
    expect(sessionForRenewal(previous, idToken, now)).toMatchObject({
      token: idToken,
      email: "reader@example.com",
      name: "Reader",
      exp: nowSeconds + 3600
    });
  });

  it("rejects a missing token, a token for another account, and a token that expires within the refresh lead time", () => {
    expect(() => sessionForRenewal(previous, null, now)).toThrow("Google returned no session.");
    expect(() => sessionForRenewal(previous, makeJwt({ email: "other@example.com", exp: nowSeconds + 3600 }), now)).toThrow(
      "Google renewed a different account."
    );
    expect(() => sessionForRenewal(previous, makeJwt({ email: "reader@example.com", exp: nowSeconds + 120 }), now)).toThrow(
      "expires too soon"
    );
  });

  it("rejects an expired token", () => {
    const expired = makeJwt({ email: "reader@example.com", exp: nowSeconds - 60 });
    expect(() => sessionForRenewal(previous, expired, now)).toThrow();
  });
});

describe("signInFailureMessage", () => {
  it("explains how to fix a missing or outdated Play services install", () => {
    expect(signInFailureMessage(new PlayServicesUnavailableError())).toBe("Update Google Play services and try again.");
  });

  it("shows only generic copy for any other failure, never the underlying message", () => {
    expect(signInFailureMessage(new Error("DEVELOPER_ERROR for reader@example.com"))).toBe(genericFailure);
    expect(signInFailureMessage("ID token")).toBe(genericFailure);
  });
});
