import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest } from "@/lib/contract";
import { bookCatalog } from "@api/server/book-catalog";

const config = vi.hoisted(() => ({
  AZURE_SEARCH_ENDPOINT: "https://search.example.test", AZURE_SEARCH_INDEX: "books",
  AZURE_SEARCH_API_VERSION: "test", AZURE_SEARCH_API_KEY: "test-key",
  AZURE_SEARCH_SEMANTIC_CONFIGURATION: undefined as string | undefined
}));
vi.mock("@api/server/config", () => ({ getConfig: () => config }));
import { retrieveBooks } from "@api/server/search";

const pediatric = bookCatalog.find((book) => book.bookId === "ghai-pediatrics")!.filename;
const general = bookCatalog.find((book) => book.bookId === "harrison-internal-medicine")!.filename;
const chunk = (id: string, title: string) => ({ chunk_id: id, title, chunk: `Reference ${id} discusses clinical mechanisms and findings with readable educational information about headache and examination.` });
const request: ChatRequest = { question: "Explain headache", includeWeb: false, history: [] };
let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;
beforeEach(() => {
  config.AZURE_SEARCH_SEMANTIC_CONFIGURATION = undefined;
  fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => vi.unstubAllGlobals());

function reply(chunks: ReturnType<typeof chunk>[]) {
  return new Response(JSON.stringify({ value: chunks }), { headers: { "Content-Type": "application/json" } });
}
function body(call: number) { return JSON.parse(String(fetcher.mock.calls[call][1]?.body)); }

describe("metadata-aware hybrid retrieval", () => {
  it("searches title/text with 50 vector candidates, keeps semantic off by default, and isolates fresh topics", async () => {
    fetcher.mockResolvedValueOnce(reply([chunk("general", general)]));
    await retrieveBooks({ ...request, history: [{ role: "user", content: "A child with asthma", includeWeb: false }] }, new AbortController().signal);
    expect(body(0)).toMatchObject({ search: request.question, searchFields: "chunk,title", top: 50, vectorQueries: [{ k: 50, kind: "text", text: request.question, fields: "text_vector" }] });
    expect(body(0).queryType).toBeUndefined();
    expect(body(0).select).not.toContain("text_vector");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("recovers general candidates when a general question is dominated by a pediatric book", async () => {
    fetcher.mockResolvedValueOnce(reply(Array.from({ length: 10 }, (_, index) => chunk(`p${index}`, pediatric))))
      .mockResolvedValueOnce(reply([chunk("adult", general)]));
    const evidence = await retrieveBooks(request, new AbortController().signal);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(body(1)).toMatchObject({ vectorFilterMode: "preFilter", top: 30 });
    expect(body(1).filter).toContain("not (search.ismatch");
    expect(body(1).filter).toContain("Ghai Essential Pediatrics");
    expect(fetcher.mock.calls[0][1]?.signal).toBe(fetcher.mock.calls[1][1]?.signal);
    expect(evidence[0]).toMatchObject({ bookId: "harrison-internal-medicine", populationScope: "adult-focused" });
    expect(evidence.some((item) => item.bookId === "ghai-pediatrics")).toBe(true);
  });

  it("looks for pediatric sources for an explicit child follow-up if the initial pool misses them", async () => {
    fetcher.mockResolvedValueOnce(reply([chunk("adult", general)]))
      .mockResolvedValueOnce(reply([chunk("child", pediatric)]));
    const evidence = await retrieveBooks({ ...request, question: "What about a 6 month old?", history: [{ role: "user", content: "Explain headache", includeWeb: false }] }, new AbortController().signal);
    expect(body(0).search).toContain("Explain headache");
    expect(body(1).filter).toMatch(/^\(search.ismatch/);
    expect(evidence[0].populationScope).toBe("pediatric");
  });

  it("enables semantic reranking only when explicitly configured", async () => {
    config.AZURE_SEARCH_SEMANTIC_CONFIGURATION = "books-semantic";
    fetcher.mockResolvedValueOnce(reply([]));
    await retrieveBooks(request, new AbortController().signal);
    expect(body(0)).toMatchObject({ queryType: "semantic", semanticConfiguration: "books-semantic" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("surfaces failure of the scope recovery query instead of silently reporting missing evidence", async () => {
    fetcher.mockResolvedValueOnce(reply(Array.from({ length: 10 }, (_, index) => chunk(`p${index}`, pediatric))))
      .mockResolvedValueOnce(new Response("", { status: 503 }));
    await expect(retrieveBooks(request, new AbortController().signal)).rejects.toThrow("unavailable");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
