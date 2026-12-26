import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCloudConversations, fetchRoomBlocks, isRoomRevoked, removeRoomMember, sendRoomMessage, toLocalMessage, unblockRoomMember, updateRoomCalc } from "../apps/frontend/web/src/lib/chats-api";
import type { CloudMessage } from "@pluto/shared/contract";

const API = "https://api.example.test";
const roomId = "room-12345678";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function summary(id: string) {
  return { id, type: "group", title: "Cardiology rounds", role: "member", createdAt: 1, updatedAt: 2, memberCount: 2 };
}

describe("room member and block actions", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_API_BASE_URL = API;
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("removes a member with a DELETE on the member route", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    expect(await removeRoomMember("token-1", roomId, "user-bob-0001")).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API}/api/rooms/${roomId}/members/user-bob-0001`);
    expect(init.method).toBe("DELETE");
    expect(init.headers).toEqual({ Authorization: "Bearer token-1" });
  });

  it("passes the server's refusal message through", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "Only the group owner can remove other members." }, 403));

    expect(await removeRoomMember("token-1", roomId, "user-bob-0001")).toEqual({
      ok: false,
      error: "Only the group owner can remove other members.",
      status: 403
    });
  });

  it("falls back to a retry message when the failure is not JSON", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>bad gateway</html>", { status: 502 }));

    expect(await removeRoomMember("token-1", roomId, "user-bob-0001")).toEqual({
      ok: false,
      error: "Could not remove this member. Please retry.",
      status: 502
    });
  });

  it("reports an unreachable server without throwing", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    expect(await removeRoomMember("token-1", roomId, "user-bob-0001")).toEqual({
      ok: false,
      error: "Could not reach the server. Please retry.",
      status: 0
    });
  });

  it("unblocks a removed member with a DELETE on the block route", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    expect(await unblockRoomMember("token-1", roomId, "user-bob-0001")).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API}/api/rooms/${roomId}/blocks/user-bob-0001`);
    expect(init.method).toBe("DELETE");
  });

  it("uses an unblock-specific retry message", async () => {
    fetchMock.mockResolvedValueOnce(new Response("nope", { status: 500 }));

    expect(await unblockRoomMember("token-1", roomId, "user-bob-0001")).toEqual({
      ok: false,
      error: "Could not unblock this person. Please retry.",
      status: 500
    });
  });

  it("returns valid removed members and skips malformed rows", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      blocks: [{ userId: "user-bob-0001", displayName: "Bob", blockedAt: 5 }, { userId: "" }]
    }));

    expect(await fetchRoomBlocks("token-1", roomId)).toEqual([{ userId: "user-bob-0001", displayName: "Bob", blockedAt: 5 }]);
  });

  it("returns null when the removed list cannot be loaded", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "Only the group owner can see removed members." }, 403));

    expect(await fetchRoomBlocks("token-1", roomId)).toBeNull();
  });
});

describe("isRoomRevoked", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_API_BASE_URL = API;
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("is true only when the room list loads and no longer includes the room", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ available: true, conversations: [summary("room-other-1234")] }));

    expect(await isRoomRevoked("token-1", roomId)).toBe(true);
  });

  it("is false while the room is still listed", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ available: true, conversations: [summary(roomId)] }));

    expect(await isRoomRevoked("token-1", roomId)).toBe(false);
  });

  it("is false when the list fails to load, so a network blip never drops a room", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await isRoomRevoked("token-1", roomId)).toBe(false);

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "down" }, 500));
    expect(await isRoomRevoked("token-1", roomId)).toBe(false);
  });

  it("is false when cloud storage is unavailable", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ available: false, conversations: [] }));

    expect(await isRoomRevoked("token-1", roomId)).toBe(false);
  });
});

describe("fetchCloudConversations viewer ID", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_API_BASE_URL = API;
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("returns the viewer's room user ID alongside the list", async () => {
    const viewerId = "a".repeat(32);
    fetchMock.mockResolvedValueOnce(jsonResponse({ available: true, conversations: [summary(roomId)], viewerId }));

    const result = await fetchCloudConversations("token-1");
    expect(result?.viewerId).toBe(viewerId);
    expect(result?.conversations.map((item) => item.id)).toEqual([roomId]);
  });

  it("leaves the viewer ID out when the server does not send one", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ available: true, conversations: [] }));

    expect((await fetchCloudConversations("token-1"))?.viewerId).toBeUndefined();
  });

  it("ignores a viewer ID that is not a plausible string", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ available: true, conversations: [], viewerId: 42 }));
    expect((await fetchCloudConversations("token-1"))?.viewerId).toBeUndefined();

    fetchMock.mockResolvedValueOnce(jsonResponse({ available: true, conversations: [], viewerId: "" }));
    expect((await fetchCloudConversations("token-1"))?.viewerId).toBeUndefined();

    fetchMock.mockResolvedValueOnce(jsonResponse({ available: true, conversations: [], viewerId: "x".repeat(101) }));
    expect((await fetchCloudConversations("token-1"))?.viewerId).toBeUndefined();
  });
});

describe("group messages with mentions", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const stored: CloudMessage = {
    id: "msg-0001",
    seq: "0000000001000_0001",
    role: "user",
    senderType: "user",
    senderId: "user-owner-0001",
    senderName: "Biswa",
    text: "Thanks @Priya Shah",
    includeWeb: false,
    sections: [],
    status: "complete",
    createdAt: 1000,
    mentions: ["user-priya-0001"]
  };

  beforeEach(() => {
    process.env.NEXT_PUBLIC_API_BASE_URL = API;
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("sends the mentioned member IDs with the message and returns them on the stored message", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: stored, shouldInvokeBot: false }));

    const result = await sendRoomMessage("token-1", roomId, { text: "Thanks @Priya Shah", includeWeb: false, clientMessageId: "msg-0001", mentions: ["user-priya-0001"] });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ text: "Thanks @Priya Shah", includeWeb: false, clientMessageId: "msg-0001", mentions: ["user-priya-0001"] });
    expect("error" in result).toBe(false);
    if (!("error" in result)) expect(result.message.mentions).toEqual(["user-priya-0001"]);
  });

  it("leaves mentions out of the body when the message names nobody", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: { ...stored, mentions: undefined }, shouldInvokeBot: false }));

    await sendRoomMessage("token-1", roomId, { text: "hello", includeWeb: false, clientMessageId: "msg-0002" });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).not.toHaveProperty("mentions");
  });

  it("copies the mentions onto the local message, so a reload keeps the highlight", () => {
    expect(toLocalMessage(stored).mentions).toEqual(["user-priya-0001"]);
    expect(toLocalMessage({ ...stored, mentions: undefined }).mentions).toBeUndefined();
  });
});

describe("calculators in a group", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => { process.env.NEXT_PUBLIC_API_BASE_URL = API; fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock); });
  afterEach(() => { delete process.env.NEXT_PUBLIC_API_BASE_URL; vi.unstubAllGlobals(); });

  it("saves new inputs with PATCH and returns the stored calculator", async () => {
    const calc = { toolId: "maintenance-fluids", state: { w: "18" }, result: "56 mL/h", updatedBy: "user-owner-0001", updatedAt: 5 };
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: { id: "c1", seq: "s1", role: "user", senderType: "user", senderId: "user-owner-0001", text: "Maintenance Fluids", includeWeb: false, sections: [], status: "complete", createdAt: 1, calc } }));
    const result = await updateRoomCalc("token-1", roomId, "c1", { seq: "s1", state: { w: "18" }, result: "56 mL/h" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe("PATCH");
    expect(url).toContain("/messages/c1");
    if ("error" in result) throw new Error(result.error);
    expect(toLocalMessage(result.message).calc).toEqual(calc);
  });
});
