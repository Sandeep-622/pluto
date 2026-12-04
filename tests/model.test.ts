import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatEvent } from "@/lib/contract";
vi.mock("@api/server/config", () => ({ getConfig: () => ({ AZURE_OPENAI_CHAT_DEPLOYMENT: "test-luna", AZURE_OPENAI_ENDPOINT: "https://model.example.test", AZURE_OPENAI_API_KEY: "offline-dummy-key" }) }));
import { modelRequest, streamModel } from "@api/server/openai";

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { vi.unstubAllGlobals(); });

function webReply(searched: boolean, url?: string) {
  const text = "A specialist educational source explains the topic.";
  const events = [
    { type: "response.output_text.delta", delta: text },
    { type: "response.completed", response: { id: "resp_offline", object: "response", status: "completed", output: [
      ...(searched ? [{ id: "search_offline", type: "web_search_call", status: "completed" }] : []),
      { id: "msg_offline", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: url ? [{ type: "url_citation", title: "Specialist education notes", url, start_index: 0, end_index: text.length }] : [] }] }
    ], usage: { input_tokens: 100, output_tokens: 20 } } }
  ];
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("") + "data: [DONE]\n\n", { headers: { "Content-Type": "text/event-stream" } });
}
describe("model request boundaries", () => {
  it("omits tools in book mode and does not inject old assistant web claims", () => {
    const result = modelRequest({ question: "Headache?", includeWeb: false, history: [{ role: "assistant", content: "An unsupported prior web claim", includeWeb: true }] }, [{ id: "B1", title: "Book", text: "Book evidence" }], false);
    expect(result.tools).toBeUndefined();
    expect(result.input).not.toContain("unsupported prior web");
    expect(result.input).toContain("Book evidence");
    expect(result.store).toBe(false);
    expect(result.instructions).toContain("descriptive ## headings");
    expect(result.instructions).toContain("concise bullet lists");
    expect(result.instructions).toContain("numbered lists only for genuinely ordered steps");
    expect(result.instructions).toContain("Cite every supported factual paragraph or list item");
  });
  it("attaches the required real web tool but never includes book text in its input", () => {
    const result = modelRequest({ question: "Headache?", includeWeb: true, history: [] }, [{ id: "B1", title: "Private book", text: "Private excerpt" }], true);
    expect(result.tools).toEqual([{ type: "web_search" }]);
    expect(result.tool_choice).toBe("required");
    expect(result.max_tool_calls).toBe(1);
    expect(result.input).not.toContain("Private excerpt");
  });
  it("uses book-only assistant turns to understand follow-ups, but never sends them to web search", () => {
    const request = { question: "Explain the second point", includeWeb: true, history: [
      { role: "user" as const, content: "Explain headache in a child", includeWeb: true },
      { role: "assistant" as const, content: "A previous book explanation [B9]", includeWeb: false }
    ] };
    const evidence = [{ id: "B1", title: "Book", text: "Current supporting passage" }];
    const books = modelRequest(request, evidence, false);
    expect(books.input).toContain("A previous book explanation");
    expect(books.input).toContain("NOT evidence");
    expect(books.input).toContain("Current supporting passage");
    expect(books.input).toContain("Explain headache in a child");
    expect(modelRequest(request, evidence, true).input).not.toContain("previous book explanation");
  });

  it("searches without domain filters and accepts an actual citation from a specialist public site", async () => {
    const url = "https://rehab-notes.example.org/headache";
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, url));
    vi.stubGlobal("fetch", fetcher);
    const events: ChatEvent[] = [];
    const usage = vi.fn();
    await streamModel({ question: "Explain rehabilitation approaches", includeWeb: true, history: [] }, [{ id: "B1", title: "Private book", text: "Private excerpt" }], true, (event) => events.push(event), new AbortController().signal, usage);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body.tools).toEqual([{ type: "web_search" }]);
    expect(body.max_tool_calls).toBe(1);
    expect(body.instructions).toContain("Do not restrict or prefer results by domain or source category");
    expect(body.instructions).toContain("broad source eligibility does not make every claim reliable");
    expect(body.instructions).toContain("descriptive ## headings");
    expect(body.instructions).toContain("concise bullet lists");
    expect(body.instructions).toContain("each factual paragraph or list item");
    expect(body.input).not.toContain("Private excerpt");
    expect(events).toContainEqual({ type: "sources", section: "web", sources: [{ kind: "web", id: "W1", title: "Specialist education notes", url }] });
    expect(usage).toHaveBeenCalledWith({ inputTokens: 100, outputTokens: 20 });
  });

  it.each([
    { searched: false, url: "https://rehab-notes.example.org/headache" },
    { searched: true, url: undefined },
    { searched: true, url: "javascript:alert(1)" }
  ])("rejects unverifiable web findings: %j", async ({ searched, url }) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(searched, url));
    vi.stubGlobal("fetch", fetcher);
    const events: ChatEvent[] = [];
    await expect(streamModel({ question: "Headache?", includeWeb: true, history: [] }, [], true, (event) => events.push(event), new AbortController().signal)).rejects.toThrow("no completed search with website citations");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(events.some((event) => event.type === "sources")).toBe(false);
  });
});
