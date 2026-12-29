import { describe, expect, it } from "vitest";
import { appStage } from "../src/session/app-stage";

describe("appStage", () => {
  it("waits while the stored session loads, whatever the profile says", () => {
    expect(appStage("loading", "checking")).toBe("loading");
    expect(appStage("loading", "done")).toBe("loading");
  });

  it("sends signed-out people to sign-in even with a finished profile", () => {
    expect(appStage("signedOut", "done")).toBe("signIn");
    expect(appStage("signedOut", "checking")).toBe("signIn");
  });

  it("holds signed-in people until the profile check settles, then routes them", () => {
    expect(appStage("signedIn", "checking")).toBe("loading");
    expect(appStage("signedIn", "needed")).toBe("onboarding");
    expect(appStage("signedIn", "done")).toBe("chat");
  });
});
