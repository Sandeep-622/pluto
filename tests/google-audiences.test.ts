import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const verifyIdToken = vi.hoisted(() => vi.fn());
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken = verifyIdToken;
  }
}));

import { verifyGoogleToken } from "@api/server/auth";
import { getCaseSettings } from "@api/server/case-config";
import { getConfig } from "@api/server/config";
import { googleAudiences } from "@api/server/google-audiences";

const web = "1111111111-web.apps.googleusercontent.com";
const android = "2222222222-android.apps.googleusercontent.com";
const ios = "3333333333-ios.apps.googleusercontent.com";

beforeEach(() => {
  for (const [key, value] of Object.entries({
    AZURE_OPENAI_ENDPOINT: "https://model.example.test",
    AZURE_OPENAI_API_KEY: "synthetic-test-key", AZURE_OPENAI_CHAT_DEPLOYMENT: "test",
    AZURE_SEARCH_ENDPOINT: "https://search.example.test",
    AZURE_SEARCH_API_KEY: "synthetic-test-key", AZURE_SEARCH_INDEX: "native",
    ENABLE_BOOK_VISUALS: "false", ENABLE_BOOK_OCR_EVIDENCE: "false", BOOK_VISUAL_RELEVANCE_METHOD: "cosine-vector-debug-v1"
  })) vi.stubEnv(key, value);
  vi.stubEnv("GOOGLE_CLIENT_ID", undefined);
  vi.stubEnv("GOOGLE_CLIENT_IDS", undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  verifyIdToken.mockReset();
});

describe("Google client IDs", () => {
  it("accepts a comma-separated list of Web, Android, and iOS client IDs without duplicates", () => {
    expect(googleAudiences({ GOOGLE_CLIENT_IDS: ` ${web}, ${android},${ios},${web} ` })).toEqual([web, android, ios]);
  });

  it("falls back to the single GOOGLE_CLIENT_ID when no list is set", () => {
    expect(googleAudiences({ GOOGLE_CLIENT_ID: web })).toEqual([web]);
  });

  it("prefers GOOGLE_CLIENT_IDS over GOOGLE_CLIENT_ID", () => {
    expect(googleAudiences({ GOOGLE_CLIENT_IDS: android, GOOGLE_CLIENT_ID: web })).toEqual([android]);
  });

  it("treats a blank list as unset, but a comma-only list fails closed", () => {
    expect(googleAudiences({ GOOGLE_CLIENT_IDS: "   ", GOOGLE_CLIENT_ID: web })).toEqual([web]);
    expect(googleAudiences({ GOOGLE_CLIENT_IDS: ",,,", GOOGLE_CLIENT_ID: web })).toEqual([]);
  });

  it("exposes the resolved list through the server configuration", () => {
    vi.stubEnv("GOOGLE_CLIENT_IDS", `${web},${android},${ios}`);
    expect(getConfig().GOOGLE_CLIENT_ID).toBe(`${web},${android},${ios}`);
  });

  it("rejects a missing or short client ID during configuration", () => {
    expect(() => getConfig()).toThrow("not configured");
    vi.stubEnv("GOOGLE_CLIENT_IDS", "short");
    expect(() => getConfig()).toThrow("not configured");
  });

  it("rejects a list that mixes valid and short client IDs", () => {
    vi.stubEnv("GOOGLE_CLIENT_IDS", `${web},short`);
    expect(() => getConfig()).toThrow("not configured");
  });

  it("resolves the case-analysis audience the same way and rejects invalid lists", () => {
    vi.stubEnv("GOOGLE_CLIENT_IDS", `${web},${android}`);
    expect(getCaseSettings().GOOGLE_CLIENT_ID).toBe(`${web},${android}`);
    vi.stubEnv("GOOGLE_CLIENT_IDS", undefined);
    vi.stubEnv("GOOGLE_CLIENT_ID", ios);
    expect(getCaseSettings().GOOGLE_CLIENT_ID).toBe(ios);
    vi.stubEnv("GOOGLE_CLIENT_ID", undefined);
    expect(() => getCaseSettings()).toThrow("Case feature configuration is invalid.");
    vi.stubEnv("GOOGLE_CLIENT_IDS", `${web},short`);
    expect(() => getCaseSettings()).toThrow("Case feature configuration is invalid.");
  });
});

describe("Google token verification", () => {
  it("accepts a token for any configured client ID", async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({ sub: "user-1", email: "user@example.test", email_verified: true, name: "User" })
    });
    await expect(verifyGoogleToken("token", `${web}, ${android},${ios}`)).resolves.toMatchObject({ sub: "user-1", email: "user@example.test" });
    expect(verifyIdToken).toHaveBeenCalledWith({ idToken: "token", audience: [web, android, ios] });
  });

  it("verifies against the resolved server configuration", async () => {
    vi.stubEnv("GOOGLE_CLIENT_IDS", `${web},${android}`);
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({ sub: "user-2", email: "second@example.test", email_verified: true })
    });
    await verifyGoogleToken("token", getConfig().GOOGLE_CLIENT_ID);
    expect(verifyIdToken).toHaveBeenCalledWith({ idToken: "token", audience: [web, android] });
  });

  it("refuses to verify a token when no client ID is configured", async () => {
    await expect(verifyGoogleToken("token", " , ")).rejects.toThrow("not configured");
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it("propagates a rejection from the verifier for a wrong audience", async () => {
    verifyIdToken.mockRejectedValue(new Error("Wrong recipient"));
    await expect(verifyGoogleToken("token", web)).rejects.toThrow("Wrong recipient");
  });
});
