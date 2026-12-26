import { randomUUID } from "node:crypto";
import { describe, expect, it } from "bun:test";
import { ALLOWED_ORIGIN, API_URL, authHeaders, mintGoogleIdToken } from "./helpers";

describe("cases and book-assets smoke checks", () => {
  it("checks case capabilities, list, create, fetch, and delete", async () => {
    const token = mintGoogleIdToken({
      sub: `conf-case-user-${Date.now()}`,
      email: "cases@example.test",
      name: "Dr. Cases"
    });

    const unauth = await fetch(`${API_URL}/cases/capabilities`, {
      headers: { Origin: ALLOWED_ORIGIN }
    });
    expect(unauth.status).toBe(401);

    const capsRes = await fetch(`${API_URL}/cases/capabilities`, {
      headers: authHeaders(token, { json: false })
    });
    expect(capsRes.status).toBe(200);
    const caps = (await capsRes.json()) as {
      enabled: boolean;
      reviewer: boolean;
      retentionDays: number;
    };
    expect(typeof caps.enabled).toBe("boolean");
    expect(caps.retentionDays).toBe(30);

    const listRes = await fetch(`${API_URL}/cases`, {
      headers: authHeaders(token, { json: false })
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { cases: unknown[] };
    expect(Array.isArray(listBody.cases)).toBe(true);

    if (caps.enabled) {
      const requestId = randomUUID();
      const createRes = await fetch(`${API_URL}/cases`, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({
          requestId,
          originalOcrConsent: true,
          lawfulUpload: true
        })
      });
      expect(createRes.status).toBe(201);
      const { case: created } = (await createRes.json()) as {
        case: { summary: { id: string; status: string } };
      };
      expect(created.summary.status).toBe("draft");

      const getRes = await fetch(`${API_URL}/cases/${created.summary.id}`, {
        headers: authHeaders(token, { json: false })
      });
      expect(getRes.status).toBe(200);

      const delRes = await fetch(`${API_URL}/cases/${created.summary.id}`, {
        method: "DELETE",
        headers: authHeaders(token, { json: false })
      });
      expect(delRes.status).toBe(204);
    }
  });

  it("enforces auth, validation, and 404 on /api/book-assets", async () => {
    const token = mintGoogleIdToken({
      sub: "conf-assets-user",
      email: "assets@example.test"
    });
    const hexA = "a".repeat(64);
    const hexB = "b".repeat(64);

    const noAuth = await fetch(`${API_URL}/book-assets/${hexA}/${hexB}/thumbnail`, {
      headers: { Origin: ALLOWED_ORIGIN }
    });
    expect(noAuth.status).toBe(401);

    const badParams = await fetch(`${API_URL}/book-assets/not-hex/not-hex/thumbnail`, {
      headers: authHeaders(token, { json: false })
    });
    expect(badParams.status).toBe(400);

    const missing = await fetch(`${API_URL}/book-assets/${hexA}/${hexB}/thumbnail`, {
      headers: authHeaders(token, { json: false })
    });
    expect(missing.status).toBe(404);
  });
});
