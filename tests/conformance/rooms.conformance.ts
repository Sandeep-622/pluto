import { randomUUID } from "node:crypto";
import { describe, expect, it } from "bun:test";
import { ALLOWED_ORIGIN, API_URL, authHeaders, collectNdjson, mintGoogleIdToken } from "./helpers";

describe("study groups / rooms lifecycle", () => {
  it("supports create, invite, join, members, realtime negotiate, @medeula ask, and leave", async () => {
    const suffix = Date.now();
    const ownerToken = mintGoogleIdToken({
      sub: `conf-room-owner-${suffix}`,
      email: "owner@example.test",
      name: "Dr. Owner"
    });
    const memberToken = mintGoogleIdToken({
      sub: `conf-room-member-${suffix}`,
      email: "member@example.test",
      name: "Dr. Member"
    });

    // 1. Create study room
    const createRes = await fetch(`${API_URL}/rooms`, {
      method: "POST",
      headers: authHeaders(ownerToken),
      body: JSON.stringify({ title: "Internal Medicine Rounds" })
    });
    expect(createRes.status).toBe(201);
    const { conversation: room } = (await createRes.json()) as {
      conversation: { id: string; type: string; title: string; role: string };
    };
    expect(room.type).toBe("group");
    expect(room.title).toBe("Internal Medicine Rounds");
    expect(room.role).toBe("owner");

    // 2. Create invite
    const inviteRes = await fetch(`${API_URL}/rooms/${room.id}/invites`, {
      method: "POST",
      headers: authHeaders(ownerToken),
      body: JSON.stringify({})
    });
    expect(inviteRes.status).toBe(200);
    const invite = (await inviteRes.json()) as { code: string; expiresAt: number };
    expect(invite.code.length).toBeGreaterThanOrEqual(8);
    expect(invite.expiresAt).toBeGreaterThan(Date.now());

    // 3. Second user joins via invite
    const joinRes = await fetch(`${API_URL}/rooms/join`, {
      method: "POST",
      headers: authHeaders(memberToken),
      body: JSON.stringify({ code: invite.code })
    });
    expect(joinRes.status).toBe(200);
    const joined = (await joinRes.json()) as {
      conversation: { id: string; type: string };
      alreadyMember: boolean;
    };
    expect(joined.conversation.id).toBe(room.id);
    expect(joined.alreadyMember).toBe(false);

    // 4. List members
    const membersRes = await fetch(`${API_URL}/rooms/${room.id}/members`, {
      headers: authHeaders(ownerToken, { json: false })
    });
    expect(membersRes.status).toBe(200);
    const { members } = (await membersRes.json()) as {
      members: Array<{ userId: string; role: string; displayName: string }>;
    };
    expect(members.length).toBe(2);
    expect(members.some((m) => m.role === "owner")).toBe(true);
    expect(members.some((m) => m.role === "member")).toBe(true);

    // 5. Negotiate realtime Web PubSub connection
    const negRes = await fetch(`${API_URL}/realtime/negotiate`, {
      method: "POST",
      headers: authHeaders(memberToken),
      body: JSON.stringify({ conversationId: room.id })
    });
    expect(negRes.status).toBe(200);
    const negotiated = (await negRes.json()) as { enabled: boolean; group?: string; url?: string };
    expect(typeof negotiated.enabled).toBe("boolean");
    if (negotiated.enabled) {
      expect(negotiated.group).toBe(`room:${room.id}`);
      expect(negotiated.url).toContain("access_token=");
    }

    // 6. Post a message mentioning @medeula
    const msgRes = await fetch(`${API_URL}/rooms/${room.id}/messages`, {
      method: "POST",
      headers: authHeaders(memberToken),
      body: JSON.stringify({
        text: "@medeula summarize first-line CAP workup",
        includeWeb: false,
        clientMessageId: randomUUID()
      })
    });
    expect(msgRes.status).toBe(200);
    const msgBody = (await msgRes.json()) as {
      message: { id: string; text: string };
      shouldInvokeBot: boolean;
    };
    expect(msgBody.shouldInvokeBot).toBe(true);

    // 7. Stream @medeula answer in the room
    const askRes = await fetch(`${API_URL}/rooms/${room.id}/ask`, {
      method: "POST",
      headers: authHeaders(memberToken),
      body: JSON.stringify({
        question: "@medeula summarize first-line CAP workup",
        includeWeb: false,
        messageId: randomUUID()
      })
    });
    expect(askRes.status).toBe(200);
    expect(askRes.headers.get("content-type")).toContain("application/x-ndjson");
    const askEvents = await collectNdjson(askRes);
    expect(askEvents[0]).toEqual({ type: "start", section: "books" });
    expect(askEvents.some((e) => e.type === "delta")).toBe(true);
    expect(askEvents.at(-1)).toEqual({ type: "done" });

    // 8. Member leaves the room
    const leaveRes = await fetch(`${API_URL}/rooms/${room.id}/members/me`, {
      method: "DELETE",
      headers: authHeaders(memberToken, { json: false })
    });
    expect(leaveRes.status).toBe(200);
    expect(await leaveRes.json()).toEqual({ ok: true });

    // Confirm member roster now has only owner
    const afterLeaveRes = await fetch(`${API_URL}/rooms/${room.id}/members`, {
      headers: authHeaders(ownerToken, { json: false })
    });
    expect(afterLeaveRes.status).toBe(200);
    const afterLeave = (await afterLeaveRes.json()) as { members: Array<{ role: string }> };
    expect(afterLeave.members.length).toBe(1);
    expect(afterLeave.members[0]?.role).toBe("owner");
  });
});

type RoomMember = { userId: string; role: string; displayName: string };

async function createRoom(token: string, title: string): Promise<string> {
  const res = await fetch(`${API_URL}/rooms`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ title })
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { conversation: { id: string } }).conversation.id;
}

async function createInvite(token: string, roomId: string): Promise<string> {
  const res = await fetch(`${API_URL}/rooms/${roomId}/invites`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({})
  });
  expect(res.status).toBe(200);
  return ((await res.json()) as { code: string }).code;
}

function joinRoom(token: string, code: string): Promise<Response> {
  return fetch(`${API_URL}/rooms/join`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ code })
  });
}

async function listMembers(token: string, roomId: string): Promise<RoomMember[]> {
  const res = await fetch(`${API_URL}/rooms/${roomId}/members`, {
    headers: authHeaders(token, { json: false })
  });
  expect(res.status).toBe(200);
  return ((await res.json()) as { members: RoomMember[] }).members;
}

describe("removed members, blocks, and group calculators", () => {
  it("blocks a removed member until the owner lifts the block, and shows blocks only to the owner", async () => {
    const suffix = randomUUID();
    const owner = mintGoogleIdToken({ sub: `conf-block-owner-${suffix}`, email: "block-owner@example.test", name: "Dr. Owner" });
    const removed = mintGoogleIdToken({ sub: `conf-block-removed-${suffix}`, email: "block-removed@example.test", name: "Dr. Removed" });
    const staying = mintGoogleIdToken({ sub: `conf-block-staying-${suffix}`, email: "block-staying@example.test", name: "Dr. Staying" });

    const roomId = await createRoom(owner, "Block review");
    const code = await createInvite(owner, roomId);
    expect((await joinRoom(removed, code)).status).toBe(200);
    expect((await joinRoom(staying, code)).status).toBe(200);

    const removedMember = (await listMembers(owner, roomId)).find((m) => m.displayName === "Dr. Removed");
    expect(removedMember).toBeDefined();
    const removedId = removedMember?.userId ?? "";

    // Only the owner may review blocks.
    const nonOwnerBlocks = await fetch(`${API_URL}/rooms/${roomId}/blocks`, {
      headers: authHeaders(staying, { json: false })
    });
    expect(nonOwnerBlocks.status).toBe(403);

    const removal = await fetch(`${API_URL}/rooms/${roomId}/members/${removedId}`, {
      method: "DELETE",
      headers: authHeaders(owner, { json: false })
    });
    expect(removal.status).toBe(200);
    expect(await removal.json()).toEqual({ ok: true });

    const blockList = await fetch(`${API_URL}/rooms/${roomId}/blocks`, {
      headers: authHeaders(owner, { json: false })
    });
    expect(blockList.status).toBe(200);
    const { blocks } = (await blockList.json()) as { blocks: Array<{ userId: string; displayName: string }> };
    expect(blocks.some((b) => b.userId === removedId && b.displayName === "Dr. Removed")).toBe(true);

    // The removed member keeps their invite link, but the block stops them rejoining.
    const blockedJoin = await joinRoom(removed, code);
    expect(blockedJoin.status).toBe(403);
    expect(((await blockedJoin.json()) as { error: string }).error).toContain("removed you");

    const unblock = await fetch(`${API_URL}/rooms/${roomId}/blocks/${removedId}`, {
      method: "DELETE",
      headers: authHeaders(owner, { json: false })
    });
    expect(unblock.status).toBe(200);
    expect(await unblock.json()).toEqual({ ok: true });

    const afterUnblock = await fetch(`${API_URL}/rooms/${roomId}/blocks`, {
      headers: authHeaders(owner, { json: false })
    });
    const { blocks: remaining } = (await afterUnblock.json()) as { blocks: Array<{ userId: string }> };
    expect(remaining.some((b) => b.userId === removedId)).toBe(false);

    const rejoined = await joinRoom(removed, code);
    expect(rejoined.status).toBe(200);
    expect(((await rejoined.json()) as { alreadyMember: boolean }).alreadyMember).toBe(false);
  });

  it("opens a group calculator, updates its inputs, and deletes it under author and owner rules", async () => {
    const suffix = randomUUID();
    const owner = mintGoogleIdToken({ sub: `conf-calc-owner-${suffix}`, email: "calc-owner@example.test", name: "Dr. Owner" });
    const author = mintGoogleIdToken({ sub: `conf-calc-author-${suffix}`, email: "calc-author@example.test", name: "Dr. Author" });
    const bystander = mintGoogleIdToken({ sub: `conf-calc-bystander-${suffix}`, email: "calc-bystander@example.test", name: "Dr. Bystander" });

    const roomId = await createRoom(owner, "Calculator room");
    const code = await createInvite(owner, roomId);
    expect((await joinRoom(author, code)).status).toBe(200);
    expect((await joinRoom(bystander, code)).status).toBe(200);

    const opened = await fetch(`${API_URL}/rooms/${roomId}/messages`, {
      method: "POST",
      headers: authHeaders(author),
      body: JSON.stringify({ text: "BMI calculator", includeWeb: false, calc: { toolId: "bmi" } })
    });
    expect(opened.status).toBe(200);
    const { message } = (await opened.json()) as {
      message: { id: string; seq: string; calc?: { toolId: string; state: Record<string, string>; result: string | null } };
    };
    expect(message.calc?.toolId).toBe("bmi");
    expect(message.calc?.result).toBeNull();

    const updated = await fetch(`${API_URL}/rooms/${roomId}/messages/${message.id}`, {
      method: "PATCH",
      headers: authHeaders(owner),
      body: JSON.stringify({ seq: message.seq, state: { weight_kg: "70", height_cm: "175" }, result: "22.9" })
    });
    expect(updated.status).toBe(200);
    const { message: saved } = (await updated.json()) as {
      message: { calc?: { state: Record<string, string>; result: string | null } };
    };
    expect(saved.calc?.state).toEqual({ weight_kg: "70", height_cm: "175" });
    expect(saved.calc?.result).toBe("22.9");

    // Inputs must be strings; a numeric value is refused before anything is saved.
    const invalidUpdate = await fetch(`${API_URL}/rooms/${roomId}/messages/${message.id}`, {
      method: "PATCH",
      headers: authHeaders(owner),
      body: JSON.stringify({ seq: message.seq, state: { weight_kg: 70 }, result: null })
    });
    expect(invalidUpdate.status).toBe(400);

    // Browsers send a preflight before a cross-origin DELETE, so the route must allow that method.
    const preflight = await fetch(`${API_URL}/rooms/${roomId}/messages/${message.id}`, {
      method: "OPTIONS",
      headers: {
        Origin: ALLOWED_ORIGIN,
        "Access-Control-Request-Method": "DELETE",
        "Access-Control-Request-Headers": "authorization"
      }
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toContain("DELETE");

    // A sequence key that the store could not have produced is refused before any lookup.
    const malformedSeq = await fetch(`${API_URL}/rooms/${roomId}/messages/${message.id}?seq=not-a-sequence`, {
      method: "DELETE",
      headers: authHeaders(owner, { json: false })
    });
    expect(malformedSeq.status).toBe(400);

    // A member who neither opened the calculator nor owns the group cannot delete it.
    const refused = await fetch(`${API_URL}/rooms/${roomId}/messages/${message.id}?seq=${message.seq}`, {
      method: "DELETE",
      headers: authHeaders(bystander, { json: false })
    });
    expect(refused.status).toBe(403);

    const deleted = await fetch(`${API_URL}/rooms/${roomId}/messages/${message.id}?seq=${message.seq}`, {
      method: "DELETE",
      headers: authHeaders(owner, { json: false })
    });
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ deleted: true });

    const again = await fetch(`${API_URL}/rooms/${roomId}/messages/${message.id}?seq=${message.seq}`, {
      method: "DELETE",
      headers: authHeaders(owner, { json: false })
    });
    expect(again.status).toBe(404);
  });
});
