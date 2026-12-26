import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "bun:test";
import {
  ALLOWED_ORIGIN,
  API_URL,
  MOBILE_CLIENT_ID,
  WEB_CLIENT_ID,
  authHeaders,
  mintGoogleIdToken
} from "./helpers";

describe("auth (Google ID tokens, multi-audience) and profile", () => {
  it("rejects missing, wrong-audience, expired, and wrongly-signed tokens", async () => {
    const noAuth = await fetch(`${API_URL}/profile`, {
      headers: { Origin: ALLOWED_ORIGIN }
    });
    expect(noAuth.status).toBe(401);

    const wrongAud = mintGoogleIdToken({
      sub: "conf-wrong-aud",
      email: "wrongaud@example.test",
      aud: "9999999999-unknown.apps.googleusercontent.com"
    });
    const wrongAudRes = await fetch(`${API_URL}/profile`, {
      headers: authHeaders(wrongAud, { json: false })
    });
    expect(wrongAudRes.status).toBe(401);

    const now = Math.floor(Date.now() / 1000);
    const expired = mintGoogleIdToken({
      sub: "conf-expired",
      email: "expired@example.test",
      iat: now - 7200,
      exp: now - 3600
    });
    const expiredRes = await fetch(`${API_URL}/profile`, {
      headers: authHeaders(expired, { json: false })
    });
    expect(expiredRes.status).toBe(401);

    const { privateKey: rogueKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" }
    });
    const rogueToken = mintGoogleIdToken(
      { sub: "conf-rogue", email: "rogue@example.test", aud: WEB_CLIENT_ID },
      { privateKey: rogueKey }
    );
    const rogueRes = await fetch(`${API_URL}/profile`, {
      headers: authHeaders(rogueToken, { json: false })
    });
    expect(rogueRes.status).toBe(401);
  });

  it("accepts tokens for both Web and Mobile audiences from GOOGLE_CLIENT_IDS", async () => {
    const webToken = mintGoogleIdToken({
      sub: "conf-multi-aud-web",
      email: "web@example.test",
      aud: WEB_CLIENT_ID
    });
    const mobileToken = mintGoogleIdToken({
      sub: "conf-multi-aud-mobile",
      email: "mobile@example.test",
      aud: MOBILE_CLIENT_ID
    });

    const webRes = await fetch(`${API_URL}/profile`, {
      headers: authHeaders(webToken, { json: false })
    });
    expect(webRes.status).toBe(200);

    const mobileRes = await fetch(`${API_URL}/profile`, {
      headers: authHeaders(mobileToken, { origin: null, json: false })
    });
    expect(mobileRes.status).toBe(200);
  });

  it("reads and persists user profile via GET and POST /api/profile", async () => {
    const token = mintGoogleIdToken({
      sub: `conf-profile-${Date.now()}`,
      email: "profile@example.test",
      name: "Dr. Profile"
    });

    const before = await fetch(`${API_URL}/profile`, {
      headers: authHeaders(token, { json: false })
    });
    expect(before.status).toBe(200);
    expect(await before.json()).toMatchObject({ completed: false });

    const invalid = await fetch(`${API_URL}/profile`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ role: "invalid_role", ageBand: "25_34" })
    });
    expect(invalid.status).toBe(400);

    const saved = await fetch(`${API_URL}/profile`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ role: "doctor", ageBand: "25_34" })
    });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({
      completed: true,
      role: "doctor",
      ageBand: "25_34"
    });

    const after = await fetch(`${API_URL}/profile`, {
      headers: authHeaders(token, { json: false })
    });
    expect(after.status).toBe(200);
    expect(await after.json()).toEqual({
      completed: true,
      role: "doctor",
      ageBand: "25_34"
    });
  });

  it("accepts valid telemetry events at POST /api/track", async () => {
    const token = mintGoogleIdToken({
      sub: "conf-track-user",
      email: "track@example.test"
    });
    const res = await fetch(`${API_URL}/track`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({
        type: "session_start",
        sessionId: "conf_session_001",
        device: "desktop"
      })
    });
    expect(res.status).toBe(204);
  });
});
