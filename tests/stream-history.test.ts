import { afterEach, describe, expect, it, vi } from "vitest";
import { readChatStream } from "@/lib/stream";
import { clearUserHistory, historyKey, loadUserHistory, requestHistory, restoreHistory, saveUserHistory, userHistoryKey, type Conversation, type Message } from "@/lib/history";
import type { ChatEvent } from "@/lib/contract";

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
  it("restores unfinished answers as stopped", () => {
    const messages = [{ id: "answer", role: "assistant", text: "", includeWeb: true, status: "loading", sections: [{ kind: "web", text: "Partial", sources: [], status: "loading" }] }];
    const saved = JSON.stringify({ version: 1, conversations: [{ id: "chat", title: "Question", updatedAt: 1, messages }] });
    const answer = restoreHistory(saved)[0].messages[0];
    expect(answer.status).toBe("stopped");
    expect(answer.sections[0].status).toBe("stopped");
    expect(answer.includeWeb).toBe(true);
  });
  it("never forwards earlier generated book or web text as evidence", () => {
    const messages: Message[] = [
      { id: "1", role: "user", text: "What is headache?", includeWeb: true, status: "complete", sections: [] },
      { id: "2", role: "assistant", text: "Secret old web claim", includeWeb: true, status: "complete", sections: [] }
    ];
    expect(requestHistory(messages)).toEqual([{ role: "user", content: "What is headache?", includeWeb: true }]);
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

describe("encrypted per-user browser history", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubStorage(initial: Record<string, string> = {}) {
    const store = new Map(Object.entries(initial));
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); }
    });
    return store;
  }

  it("isolates, encrypts, and clears chats per subHash while removing legacy plaintext", async () => {
    const store = stubStorage({ [historyKey]: "legacy-plaintext-chat" });
    const sample: Conversation[] = [{
      id: "c1",
      title: "Private chest pain question",
      updatedAt: 1,
      messages: [{ id: "m1", role: "user", text: "What causes angina?", includeWeb: false, sections: [], status: "complete" }]
    }];

    const keyA = await userHistoryKey("google-sub-alpha");
    const keyB = await userHistoryKey("google-sub-beta");
    expect(keyA).toMatch(/^pluto-chats-v2:[0-9a-f]{24}$/);
    expect(keyA).not.toContain("google-sub-alpha");
    expect(keyA).not.toBe(keyB);

    await saveUserHistory("google-sub-alpha", sample);
    expect(store.has(historyKey)).toBe(false);
    const rawStored = store.get(keyA) ?? "";
    expect(rawStored).not.toContain("angina");
    expect(rawStored).not.toContain("Private chest pain");

    await expect(loadUserHistory("google-sub-alpha")).resolves.toEqual(sample);
    await expect(loadUserHistory("google-sub-beta")).resolves.toEqual([]);

    store.set(keyA, JSON.stringify({ ...JSON.parse(rawStored), data: "dGFtcGVyZWQ=" }));
    await expect(loadUserHistory("google-sub-alpha")).rejects.toThrow();

    await clearUserHistory("google-sub-alpha");
    expect(store.has(keyA)).toBe(false);
  });
});
