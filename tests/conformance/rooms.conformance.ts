import { randomUUID } from "node:crypto";
import { describe, expect, it } from "bun:test";
import { API_URL, authHeaders, collectNdjson, mintGoogleIdToken } from "./helpers";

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
