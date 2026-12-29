import { describe, expect, it } from "vitest";
import {
  decideGate,
  gateRedirect,
  homeRoute,
  onboardingRoute,
  type ProfileLoad
} from "../src/profile/gate-decision";

const pending: ProfileLoad = { state: "loading" };
const failed: ProfileLoad = { state: "error" };
const incomplete: ProfileLoad = { state: "loaded", completed: false };
const completed: ProfileLoad = { state: "loaded", completed: true };

describe("decideGate", () => {
  it("waits while the session is still restoring", () => {
    expect(decideGate({ session: "loading", profile: pending })).toBe("wait");
    expect(decideGate({ session: "loading", profile: completed })).toBe("wait");
  });

  it("leaves signed-out users to AuthGate", () => {
    expect(decideGate({ session: "signedOut", profile: pending })).toBe("continue");
    expect(decideGate({ session: "signedOut", profile: failed })).toBe("continue");
  });

  it("waits for a profile that is loading or failed", () => {
    expect(decideGate({ session: "signedIn", profile: pending })).toBe("wait");
    expect(decideGate({ session: "signedIn", profile: failed })).toBe("wait");
  });

  it("sends incomplete profiles to onboarding and lets completed ones through", () => {
    expect(decideGate({ session: "signedIn", profile: incomplete })).toBe("onboarding");
    expect(decideGate({ session: "signedIn", profile: completed })).toBe("continue");
  });
});

describe("gateRedirect", () => {
  it("moves incomplete users to onboarding from any other route", () => {
    expect(gateRedirect({ session: "signedIn", decision: "onboarding", pathname: "/", editing: false })).toBe(onboardingRoute);
    expect(gateRedirect({ session: "signedIn", decision: "onboarding", pathname: "/c/abc", editing: false })).toBe(onboardingRoute);
  });

  it("keeps incomplete users on onboarding", () => {
    expect(gateRedirect({ session: "signedIn", decision: "onboarding", pathname: onboardingRoute, editing: false })).toBeNull();
  });

  it("moves completed users off onboarding unless they are editing", () => {
    expect(gateRedirect({ session: "signedIn", decision: "continue", pathname: onboardingRoute, editing: false })).toBe(homeRoute);
    expect(gateRedirect({ session: "signedIn", decision: "continue", pathname: onboardingRoute, editing: true })).toBeNull();
  });

  it("leaves completed users on the app routes alone", () => {
    expect(gateRedirect({ session: "signedIn", decision: "continue", pathname: homeRoute, editing: false })).toBeNull();
    expect(gateRedirect({ session: "signedIn", decision: "continue", pathname: "/settings", editing: false })).toBeNull();
  });

  it("never redirects signed-out users or while waiting", () => {
    expect(gateRedirect({ session: "signedOut", decision: "continue", pathname: onboardingRoute, editing: false })).toBeNull();
    expect(gateRedirect({ session: "loading", decision: "wait", pathname: "/", editing: false })).toBeNull();
    expect(gateRedirect({ session: "signedIn", decision: "wait", pathname: "/", editing: false })).toBeNull();
  });
});
