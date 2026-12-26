import { randomUUID } from "node:crypto";
import { describe, expect, it } from "bun:test";
import { API_URL, authHeaders, collectNdjson, mintGoogleIdToken } from "./helpers";

describe("1:1 chat lifecycle and NDJSON streaming", () => {
  it("streams NDJSON events, persists conversation and messages, renames, records feedback, and deletes", async () => {
    const token = mintGoogleIdToken({
      sub: `conf-chat-user-${Date.now()}`,
      email: "chat@example.test",
      name: "Dr. Chat"
    });
    const conversationId = randomUUID();
    const userMessageId = randomUUID();
    const botMessageId = randomUUID();

    // 1. Stream a 1:1 chat answer
    const chatRes = await fetch(`${API_URL}/chat`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({
        question: "What is the first-line evaluation for community-acquired pneumonia?",
        includeWeb: false,
        conversationId,
        userMessageId,
        messageId: botMessageId
      })
    });
    expect(chatRes.status).toBe(200);
    expect(chatRes.headers.get("content-type")).toContain("application/x-ndjson");

    const events = await collectNdjson(chatRes);
    expect(events[0]).toEqual({ type: "start", section: "books" });
    const deltas = events.filter((e) => e.type === "delta");
    expect(deltas.length).toBeGreaterThan(0);
    const fullText = deltas.map((e) => e.text).join("");
    expect(fullText).toContain("[B1]");

    const sourcesEvent = events.find((e) => e.type === "sources");
    expect(sourcesEvent).toBeDefined();
    if (sourcesEvent && sourcesEvent.type === "sources") {
      expect(sourcesEvent.section).toBe("books");
      expect(sourcesEvent.sources.length).toBeGreaterThan(0);
      expect(sourcesEvent.sources[0]?.kind).toBe("books");
    }

    expect(events.some((e) => e.type === "section-done" && e.section === "books")).toBe(true);
    expect(events.at(-1)).toEqual({ type: "done" });

    // 2. List conversations and confirm the new conversation is present
    const listRes = await fetch(`${API_URL}/conversations`, {
      headers: authHeaders(token, { json: false })
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      available: boolean;
      viewerId?: string;
      conversations: Array<{ id: string; type: string; title: string }>;
    };
    expect(listBody.available).toBe(true);
    expect(listBody.viewerId).toBeDefined();
    const created = listBody.conversations.find((c) => c.id === conversationId);
    expect(created).toBeDefined();
    expect(created?.type).toBe("direct");

    // 3. List messages in the conversation
    const msgsRes = await fetch(`${API_URL}/conversations/${conversationId}/messages`, {
      headers: authHeaders(token, { json: false })
    });
    expect(msgsRes.status).toBe(200);
    const msgsBody = (await msgsRes.json()) as {
      messages: Array<{ id: string; role: string; status: string }>;
    };
    expect(msgsBody.messages.length).toBe(2);
    expect(msgsBody.messages[0]?.role).toBe("user");
    expect(msgsBody.messages[1]?.role).toBe("assistant");
    expect(msgsBody.messages[1]?.status).toBe("complete");

    // 4. Rename the conversation
    const renameRes = await fetch(`${API_URL}/conversations/${conversationId}`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ title: "CAP Evaluation Notes" })
    });
    expect(renameRes.status).toBe(200);
    const renameBody = (await renameRes.json()) as { conversation: { title: string } };
    expect(renameBody.conversation.title).toBe("CAP Evaluation Notes");

    // 5. Submit feedback on the assistant message
    const feedbackRes = await fetch(`${API_URL}/feedback`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({
        messageId: botMessageId,
        feedback: "helpful",
        includeWeb: false,
        conversationId
      })
    });
    expect(feedbackRes.status).toBe(200);
    expect(await feedbackRes.json()).toEqual({ ok: true, feedback: "helpful" });

    // 6. Delete the conversation
    const deleteRes = await fetch(`${API_URL}/conversations/${conversationId}`, {
      method: "DELETE",
      headers: authHeaders(token, { json: false })
    });
    expect(deleteRes.status).toBe(200);
    expect(await deleteRes.json()).toEqual({ ok: true });

    const afterDeleteRes = await fetch(`${API_URL}/conversations/${conversationId}/messages`, {
      headers: authHeaders(token, { json: false })
    });
    expect(afterDeleteRes.status).toBe(404);
  });
});

describe("1:1 conversation import", () => {
  it("imports a conversation once, skips stale or already-imported ones, and validates the payload", async () => {
    const token = mintGoogleIdToken({
      sub: `conf-import-user-${randomUUID()}`,
      email: "import@example.test",
      name: "Dr. Import"
    });
    const conversationId = randomUUID();
    const payload = {
      conversations: [{
        id: conversationId,
        title: "Imported CAP notes",
        updatedAt: Date.now(),
        messages: [
          { id: "imp-user-1", role: "user", text: "Imported question", includeWeb: false, sections: [], status: "complete" },
          { id: "imp-bot-1", role: "assistant", text: "Imported answer", includeWeb: false, sections: [], status: "complete" }
        ]
      }]
    };

    const empty = await fetch(`${API_URL}/conversations`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ conversations: [] })
    });
    expect(empty.status).toBe(400);

    const notJson = await fetch(`${API_URL}/conversations`, {
      method: "POST",
      headers: authHeaders(token, { json: false }),
      body: JSON.stringify(payload)
    });
    expect(notJson.status).toBe(415);

    const imported = await fetch(`${API_URL}/conversations`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(payload)
    });
    expect(imported.status).toBe(200);
    expect(await imported.json()).toEqual({ imported: 1 });

    // Importing the same conversation again is a no-op for the viewer.
    const repeated = await fetch(`${API_URL}/conversations`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(payload)
    });
    expect(await repeated.json()).toEqual({ imported: 0 });

    // A conversation last updated long ago is outside retention and is not imported.
    const stale = await fetch(`${API_URL}/conversations`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ conversations: [{ id: randomUUID(), title: "Too old", updatedAt: 1, messages: [] }] })
    });
    expect(await stale.json()).toEqual({ imported: 0 });

    const messagesRes = await fetch(`${API_URL}/conversations/${conversationId}/messages`, {
      headers: authHeaders(token, { json: false })
    });
    expect(messagesRes.status).toBe(200);
    const { messages } = (await messagesRes.json()) as { messages: Array<{ id: string; role: string; text: string }> };
    expect(messages.map((m) => m.id)).toEqual(["imp-user-1", "imp-bot-1"]);
    expect(messages[1]?.text).toBe("Imported answer");
  });
});
