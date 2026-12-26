import type { HttpRequest } from "@azure/functions";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHandlers } from "../apps/api/src/http";
import { reserveRoomBotQuota, resetRoomBotQuotas } from "../apps/api/src/server/limits";
import { createRealtimeService, parseWebPubSubConnectionString } from "../apps/api/src/server/realtime";
import { msUntilSessionRefresh } from "../apps/frontend/web/src/lib/auth";
import type { ChatStore } from "../apps/api/src/server/chat-store";

function jsonRequest(
  body: unknown,
  options?: { method?: string; token?: string; params?: Record<string, string> }
): HttpRequest {
  const encoded = new TextEncoder().encode(JSON.stringify(body));
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoded);
      controller.close();
    }
  });
  const headers = new Headers({
    "content-type": "application/json",
    origin: "http://localhost:3201"
  });
  if (options?.token) headers.set("authorization", `Bearer ${options.token}`);
  return {
    method: options?.method ?? "POST",
    headers,
    params: options?.params ?? {},
    query: new URLSearchParams(),
    body: stream
  } as unknown as HttpRequest;
}

describe("Phase 4 realtime, quotas, and silent refresh", () => {
  beforeEach(() => {
    process.env.ALLOWED_ORIGINS = "http://localhost:3201";
    resetRoomBotQuotas();
  });

  it("parses valid Web PubSub connection strings and rejects malformed ones", () => {
    const parsed = parseWebPubSubConnectionString(
      "Endpoint=https://medeula-wps.webpubsub.azure.com/;AccessKey=supersecretkey123;Version=1.0;",
      "study"
    );
    expect(parsed).toEqual({
      endpoint: "https://medeula-wps.webpubsub.azure.com",
      accessKey: "supersecretkey123",
      hub: "study"
    });
    expect(parseWebPubSubConnectionString("")).toBeUndefined();
    expect(parseWebPubSubConnectionString("Endpoint=not-a-url;AccessKey=abc")).toBeUndefined();
  });

  it("negotiates a room-scoped Web PubSub URL and publishes events over REST", async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 202 });
    const service = createRealtimeService(
      () => "Endpoint=https://medeula-wps.webpubsub.azure.com;AccessKey=test-secret;Version=1.0;",
      () => "medeula",
      mockFetch as unknown as typeof fetch
    );
    expect(service.isEnabled()).toBe(true);

    const negotiated = service.negotiateRoomClient("user-1", "room-abc", 1_700_000_000_000);
    expect(negotiated.enabled).toBe(true);
    if (negotiated.enabled) {
      expect(negotiated.group).toBe("room:room-abc");
      expect(negotiated.url).toMatch(/^wss:\/\/medeula-wps\.webpubsub\.azure\.com\/client\/hubs\/medeula\?access_token=/);
    }

    const ok = await service.publishRoomEvent("room-abc", { type: "members.changed", roomId: "room-abc" });
    expect(ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://medeula-wps.webpubsub.azure.com/api/hubs/medeula/groups/room%3Aroom-abc/:send?api-version=2021-10-01");
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer /);
  });

  it("drops a removed or departed member's sockets from the room group over REST", async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const service = createRealtimeService(
      () => "Endpoint=https://medeula-wps.webpubsub.azure.com;AccessKey=test-secret;Version=1.0;",
      () => "medeula",
      mockFetch as unknown as typeof fetch
    );

    expect(await service.removeUserFromRoom("room-abc", "user-1")).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://medeula-wps.webpubsub.azure.com/api/hubs/medeula/users/user-1/groups/room%3Aroom-abc?api-version=2021-10-01");
    expect(init.method).toBe("DELETE");
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer /);
  });

  it("reports a failed group removal and skips it when realtime is not configured", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const mockFetch = vi.fn().mockRejectedValue(new Error("network down"));
    const configured = createRealtimeService(
      () => "Endpoint=https://medeula-wps.webpubsub.azure.com;AccessKey=test-secret;Version=1.0;",
      () => "medeula",
      mockFetch as unknown as typeof fetch
    );
    expect(await configured.removeUserFromRoom("room-abc", "user-1")).toBe(false);

    const disabled = createRealtimeService(() => undefined, () => "medeula", mockFetch as unknown as typeof fetch);
    expect(await disabled.removeUserFromRoom("room-abc", "user-1")).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("enforces per-room and per-user hourly @medeula quotas", () => {
    const now = 1_700_000_000_000;
    expect(reserveRoomBotQuota("room-1", "u1", now, { roomHourly: 2, userHourly: 5 })).toEqual({ allowed: true });
    expect(reserveRoomBotQuota("room-1", "u2", now + 1000, { roomHourly: 2, userHourly: 5 })).toEqual({ allowed: true });
    const roomBlocked = reserveRoomBotQuota("room-1", "u3", now + 2000, { roomHourly: 2, userHourly: 5 });
    expect(roomBlocked.allowed).toBe(false);
    if (!roomBlocked.allowed) expect(roomBlocked.retryAfterSec).toBeGreaterThan(0);

    const userBlocked = reserveRoomBotQuota("room-2", "u1", now + 3000, { roomHourly: 10, userHourly: 1 });
    expect(userBlocked.allowed).toBe(false);
  });

  it("computes silent refresh lead time 3 minutes before Google session expiry", () => {
    const now = 1_700_000_000_000;
    const expSec = Math.floor((now + 10 * 60 * 1000) / 1000);
    const delay = msUntilSessionRefresh({ token: "t", email: "a@b.com", exp: expSec }, now);
    expect(delay).toBe(7 * 60 * 1000);

    const nearExpSec = Math.floor((now + 60 * 1000) / 1000);
    expect(msUntilSessionRefresh({ token: "t", email: "a@b.com", exp: nearExpSec }, now)).toBe(0);
  });

  it("authorizes /api/realtime/negotiate by group membership and enforces roomAsk 429 quota", async () => {
    const mockStore = {
      isAvailable: () => true,
      assertMember: vi.fn(async (_uid: string, id: string) =>
        id === "room-11111111"
          ? { id, type: "group" as const, title: "Cardiology", role: "member" as const, createdAt: 1, updatedAt: 1, memberCount: 2 }
          : undefined
      )
    } as unknown as ChatStore;

    const handlers = createHandlers({
      getConfig: () => ({ CHAT_ENABLED: "true", ENABLE_WEB_SEARCH: "true", GOOGLE_CLIENT_ID: "cid" }),
      reserveRequest: () => () => undefined,
      reserveRoomBotQuota: () => ({ allowed: false, retryAfterSec: 120, reason: "Hourly room limit reached." }),
      runChat: vi.fn(),
      verifyAuth: async () => ({ sub: "sub-1", email: "doc@example.com", name: "Dr. A" }),
      chatStore: mockStore,
      realtime: createRealtimeService(() => undefined)
    });

    const denied = await handlers.realtimeNegotiate(
      jsonRequest({ conversationId: "room-99999999" }, { token: "tok" })
    );
    expect(denied.status).toBe(403);

    const ok = await handlers.realtimeNegotiate(
      jsonRequest({ conversationId: "room-11111111" }, { token: "tok" })
    );
    expect(ok.status).toBe(200);
    expect(ok.jsonBody).toEqual({ enabled: false });

    const quotaExceeded = await handlers.roomAsk(
      jsonRequest({ question: "@medeula explain atrial fibrillation", includeWeb: false }, { token: "tok", params: { id: "room-11111111" } })
    );
    expect(quotaExceeded.status).toBe(429);
    expect((quotaExceeded.headers as Record<string, string>)["Retry-After"]).toBe("120");
  });
});
