import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readChatStream } from "@pluto/shared/stream";
import { CHAT_TTL_MS, requestHistory, restoreHistory, type Message } from "@/lib/history";
import { applyChatEventToSections, streamEventSchema, webImageSchema, type ChatEvent } from "@pluto/shared/contract";

describe("chat transport and history", () => {
  it("decodes events across network and Unicode byte boundaries", async () => {
    const text = `${JSON.stringify({ type: "delta", section: "books", text: "β headache" })}\n${JSON.stringify({ type: "done" })}\n`;
    const bytes = new TextEncoder().encode(text);
    const body = new ReadableStream({ start(controller) { for (const byte of bytes) controller.enqueue(new Uint8Array([byte])); controller.close(); } });
    const events: ChatEvent[] = [];
    await readChatStream(new Response(body), (event) => events.push(event));
    expect(events).toEqual([{ type: "delta", section: "books", text: "β headache" }, { type: "done" }]);
  });
  it("does not report a truncated stream as completed", async () => {
    await expect(readChatStream(new Response('{"type":"start","section":"books"}\n'), () => {})).rejects.toThrow("before the answer finished");
  });
  it("restores unfinished answers as stopped and drops chats older than 15 days", () => {
    const now = 1_700_000_000_000;
    const messages = [{ id: "answer", role: "assistant", text: "", includeWeb: true, status: "loading", sections: [{ kind: "web", text: "Partial", sources: [], status: "loading" }] }];
    const saved = JSON.stringify({
      version: 1,
      conversations: [
        { id: "chat", title: "Question", updatedAt: now - 1000, messages },
        { id: "expired-chat", title: "Old question", updatedAt: now - CHAT_TTL_MS - 1000, messages: [] }
      ]
    });
    const restored = restoreHistory(saved, now);
    expect(restored.map((c) => c.id)).toEqual(["chat"]);
    const answer = restored[0].messages[0];
    expect(answer.status).toBe("stopped");
    expect(answer.sections[0].status).toBe("stopped");
    expect(answer.includeWeb).toBe(true);
  });
  it("transports and restores sourced web images without sending them into later model context", async () => {
    const image = { url: "https://images.example.org/nephron.png", sourceUrl: "https://education.example.org/nephron", caption: "Labeled nephron" };
    const events: ChatEvent[] = [{ type: "sources", section: "web", sources: [], images: [image] }, { type: "done" }];
    const received: ChatEvent[] = [];
    await readChatStream(new Response(events.map((event) => JSON.stringify(event)).join("\n")), (event) => received.push(event));
    expect(received).toEqual(events);
    const messages: Message[] = [
      { id: "user", role: "user", text: "Show a nephron", includeWeb: true, status: "complete", sections: [] },
      { id: "answer", role: "assistant", text: "", includeWeb: true, status: "complete", sections: [{ kind: "web", text: "Web explanation", sources: [], images: [image], imageNotice: "Image availability varies.", status: "complete" }] }
    ];
    const now = Date.now();
    const saved = JSON.stringify({ version: 1, conversations: [{ id: "chat", title: "Nephron", updatedAt: now, messages }] });
    expect(restoreHistory(saved, now)[0].messages[1].sections[0]).toMatchObject({ images: [image], imageNotice: "Image availability varies." });
    expect(requestHistory(messages)).toEqual([{ role: "user", content: "Show a nephron", includeWeb: true }]);
    expect(streamEventSchema.safeParse({ type: "sources", section: "books", sources: [], images: [image] }).success).toBe(false);
    expect(streamEventSchema.safeParse({ type: "sources", section: "web", sources: [], images: Array(4).fill(image) }).success).toBe(false);
    const legacySourcesEvent = z.object({ type: z.literal("sources"), section: z.enum(["web", "books"]), sources: z.array(z.unknown()) });
    expect(legacySourcesEvent.parse(events[0])).toEqual({ type: "sources", section: "web", sources: [] });
  });
  it.each([
    "not a URL", "javascript:alert(1)", "data:image/svg+xml,<svg/>", "http://images.example.org/image.png",
    "https://reader:password@images.example.org/image.png", "https://images.example.org:8443/image.png",
    "https://localhost/image.png", "https://test.local/image.png", "https://test.internal/image.png",
    "https://home.arpa/image.png", "https://router.home.arpa/image.png",
    "https://images.router.home.arpa/image.png", "https://ROUTER.HOME.ARPA/image.png",
    "https://127.0.0.1/image.png", "https://10.0.0.1/image.png", "https://2130706433/image.png",
    "https://[::1]/image.png", "https://[::ffff:127.0.0.1]/image.png"
  ])("rejects unsafe image and source URLs: %s", (url) => {
    const valid = "https://images.example.org/image.png";
    expect(webImageSchema.safeParse({ url, sourceUrl: valid }).success).toBe(false);
    expect(webImageSchema.safeParse({ url: valid, sourceUrl: url }).success).toBe(false);
    expect(webImageSchema.safeParse({ url: valid, sourceUrl: valid, thumbnailUrl: url }).success).toBe(false);
  });
  it.each(["https://home.arpa.example.org/image.png", "https://not-home.arpa/image.png"])("does not block a different hostname containing home.arpa: %s", (url) => {
    expect(webImageSchema.safeParse({ url, sourceUrl: url, thumbnailUrl: url }).success).toBe(true);
  });
  it("never forwards earlier generated book or web text as evidence", () => {
    const messages: Message[] = [
      { id: "1", role: "user", text: "What is headache?", includeWeb: true, status: "complete", sections: [] },
      { id: "2", role: "assistant", text: "Secret old web claim", includeWeb: true, status: "complete", sections: [] }
    ];
    expect(requestHistory(messages)).toEqual([{ role: "user", content: "What is headache?", includeWeb: true }]);
  });
  it("transports, persists and labels combined context without turning it into book-only history", async () => {
    const image = { url: "https://images.example.org/diagram.png", sourceUrl: "https://education.example.org/topic" };
    const events: ChatEvent[] = [
      { type: "start", section: "combined" },
      { type: "delta", section: "combined", text: "Combined explanation. [B1] [W1]" },
      { type: "sources", section: "combined", sources: [
        { kind: "books", id: "B1", title: "Book", excerpt: "A retrieved passage." },
        { kind: "web", id: "W1", title: "Website", url: image.sourceUrl }
      ], images: [image] },
      { type: "section-done", section: "combined" },
      { type: "done" }
    ];
    let sections: Message["sections"] = [];
    await readChatStream(new Response(events.map((event) => JSON.stringify(event)).join("\n")), (event) => { sections = applyChatEventToSections(sections, event); });
    expect(sections).toHaveLength(1);
    const messages: Message[] = [
      { id: "user", role: "user", text: "Explain the topic", includeWeb: true, status: "complete", sections: [] },
      { id: "answer", role: "assistant", text: "", includeWeb: true, status: "complete", sections }
    ];
    const saved = JSON.stringify({ version: 1, conversations: [{ id: "chat", title: "Topic", updatedAt: Date.now(), messages }] });
    const restored = restoreHistory(saved)[0].messages;
    expect(restored[1].sections).toEqual(sections);
    expect(requestHistory(restored)).toEqual([
      { role: "user", content: "Explain the topic", includeWeb: true },
      { role: "assistant", content: sections[0].text, includeWeb: true }
    ]);
    const warned = applyChatEventToSections(sections, { type: "notice", section: "combined", message: "Web unavailable." });
    const failed = applyChatEventToSections(warned, { type: "error", section: "combined", message: "Synthesis incomplete." });
    expect(failed[0].notice).toBe("Web unavailable.\nSynthesis incomplete.");
    expect(requestHistory([messages[0], { ...messages[1], sections: failed, status: "error" }])).toHaveLength(1);
  });
  it("retains recent completed book turns as context, excluding web, partial and unverified sections", () => {
    const user: Message = { id: "user", role: "user", text: "Explain headache", includeWeb: true, status: "complete", sections: [] };
    const answer: Message = { id: "answer", role: "assistant", text: "", includeWeb: true, status: "complete", sections: [
      { kind: "web", text: "Private previous web finding", status: "complete", sources: [{ kind: "web", id: "W1", title: "Website", url: "https://example.test/" }] },
      { kind: "books", text: "First point. Second point. [B1]", status: "complete", sources: [{ kind: "books", id: "B1", title: "Book" }] }
    ] };
    const messages = [user, answer, { ...user, text: "Explain the second point" }, { ...answer, status: "stopped" as const }];
    expect(requestHistory(messages)).toEqual([
      { role: "user", content: "Explain headache", includeWeb: true },
      { role: "assistant", content: "First point. Second point. [B1]", includeWeb: false },
      { role: "user", content: "Explain the second point", includeWeb: true }
    ]);
    expect(requestHistory([user, { ...answer, sections: answer.sections.map((section) => ({ ...section, notice: "Unverified citation" })) }])).toHaveLength(1);
  });
  it.each([
    { name: "retains completed books after web failure", messageStatus: "error", bookStatus: "complete", cited: true, notice: undefined, retain: true },
    { name: "excludes in-flight messages despite completed books", messageStatus: "loading", bookStatus: "complete", cited: true, notice: undefined, retain: false },
    { name: "excludes stopped messages despite completed books", messageStatus: "stopped", bookStatus: "complete", cited: true, notice: undefined, retain: false },
    { name: "excludes unfinished books after web failure", messageStatus: "error", bookStatus: "loading", cited: true, notice: undefined, retain: false },
    { name: "excludes failed books after web failure", messageStatus: "error", bookStatus: "error", cited: true, notice: undefined, retain: false },
    { name: "excludes stopped books after web failure", messageStatus: "error", bookStatus: "stopped", cited: true, notice: undefined, retain: false },
    { name: "excludes uncited books after web failure", messageStatus: "error", bookStatus: "complete", cited: false, notice: undefined, retain: false },
    { name: "excludes unverified books after web failure", messageStatus: "error", bookStatus: "complete", cited: true, notice: "Unverified citation", retain: false }
  ] as const)("$name", ({ messageStatus, bookStatus, cited, notice, retain }) => {
    const user: Message = { id: "user", role: "user", text: "Explain headache", includeWeb: true, status: "complete", sections: [] };
    const answer: Message = { id: "answer", role: "assistant", text: "", includeWeb: true, status: messageStatus, sections: [
      { kind: "web", text: "Partial web text must not enter history", status: "error", sources: [], notice: "Web research failed" },
      { kind: "books", text: "Completed book context. [B1]", status: bookStatus, sources: cited ? [{ kind: "books", id: "B1", title: "Book" }] : [], notice }
    ] };
    expect(requestHistory([user, answer])).toEqual([
      { role: "user", content: user.text, includeWeb: true },
      ...(retain ? [{ role: "assistant" as const, content: "Completed book context. [B1]", includeWeb: false }] : [])
    ]);
  });
  it("bounds recent pairs and encoded history size and preserves local history compatibility", () => {
    const messages: Message[] = Array.from({ length: 10 }, (_, index) => [
      { id: `u${index}`, role: "user" as const, text: `Question ${index} ${"\u0000".repeat(2000)}`, includeWeb: false, status: "complete" as const, sections: [] },
      { id: `a${index}`, role: "assistant" as const, text: "", includeWeb: false, status: "complete" as const, sections: [{ kind: "books" as const, text: "\u0000".repeat(8000), sources: [{ kind: "books" as const, id: "B1", title: "Book" }], status: "complete" as const }] }
    ]).flat();
    const turns = requestHistory(messages);
    expect(turns.length).toBeLessThanOrEqual(6);
    expect(turns[0].role).toBe("user");
    expect(new TextEncoder().encode(JSON.stringify(turns)).length).toBeLessThanOrEqual(50000);
    expect(JSON.stringify(turns)).not.toContain("Question 6");
    expect(requestHistory([])).toEqual([]);
  });
});
