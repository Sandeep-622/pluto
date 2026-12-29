import { describe, expect, it } from "vitest";
import { authGateAction } from "../src/auth/auth-gate-decision";

describe("authGateAction", () => {
  it("renders nothing while the stored session loads, on any route", () => {
    expect(authGateAction("loading", "/")).toEqual({ type: "wait" });
    expect(authGateAction("loading", "/sign-in")).toEqual({ type: "wait" });
  });

  it("sends signed-out users from every other route to /sign-in", () => {
    for (const pathname of ["/", "/c/abc123", "/history", "/settings", "/onboarding"]) {
      expect(authGateAction("signedOut", pathname)).toEqual({ type: "redirect", href: "/sign-in" });
    }
    expect(authGateAction("signedOut", "/sign-in")).toEqual({ type: "show" });
  });

  it("moves signed-in users off /sign-in and leaves every other route alone", () => {
    expect(authGateAction("signedIn", "/sign-in")).toEqual({ type: "redirect", href: "/" });
    for (const pathname of ["/", "/c/abc123", "/history", "/onboarding"]) {
      expect(authGateAction("signedIn", pathname)).toEqual({ type: "show" });
    }
  });
});
