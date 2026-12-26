import { describe, expect, it } from "bun:test";
import { ALLOWED_ORIGIN, API_URL, authHeaders, mintGoogleIdToken } from "./helpers";

describe("health, CORS, and no-Origin clients", () => {
  it("returns ok health with CORS headers for an allowed Origin", async () => {
    const res = await fetch(`${API_URL}/health`, {
      headers: { Origin: ALLOWED_ORIGIN }
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(ALLOWED_ORIGIN);
    expect(res.headers.get("vary")).toContain("Origin");
    const body = (await res.json()) as { status: string; webAvailable: boolean };
    expect(body.status).toBe("ok");
    expect(typeof body.webAvailable).toBe("boolean");
  });

  it("allows requests without an Origin header (mobile and native clients)", async () => {
    const res = await fetch(`${API_URL}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("ok");

    const token = mintGoogleIdToken({
      sub: "conf-native-user",
      email: "native@example.test",
      name: "Native Client"
    });
    const profileRes = await fetch(`${API_URL}/profile`, {
      headers: authHeaders(token, { origin: null, json: false })
    });
    expect(profileRes.status).toBe(200);
    expect(profileRes.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("handles CORS preflight OPTIONS and rejects untrusted origins", async () => {
    const preflight = await fetch(`${API_URL}/chat`, {
      method: "OPTIONS",
      headers: {
        Origin: ALLOWED_ORIGIN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type, authorization"
      }
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe(ALLOWED_ORIGIN);
    expect(preflight.headers.get("access-control-allow-methods")).toContain("POST");

    const badOrigin = await fetch(`${API_URL}/health`, {
      headers: { Origin: "https://evil.example" }
    });
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.headers.get("access-control-allow-origin")).toBeNull();
  });
});
