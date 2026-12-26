import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest } from "@pluto/shared/contract";
import { bookCatalog, indexedMetadata } from "@api/server/book-catalog";
import type { QueryPlan } from "@api/server/query-planner";

const config = vi.hoisted(() => ({
  AZURE_SEARCH_ENDPOINT: "https://search.example.test", AZURE_SEARCH_INDEX: "books",
  AZURE_SEARCH_API_VERSION: "test", AZURE_SEARCH_API_KEY: "test-key",
  AZURE_SEARCH_SEMANTIC_CONFIGURATION: undefined as string | undefined
}));
const planner = vi.hoisted(() => vi.fn());
vi.mock("@api/server/config", () => ({ getConfig: () => config }));
vi.mock("@api/server/query-planner", () => ({ planQuery: planner }));
import { retrieveBooks, searchRequest } from "@api/server/search";

const request: ChatRequest = { question: "Explain headache", includeWeb: false, history: [] };
const plan: QueryPlan = {
  standaloneQuestion: request.question, searchQuery: "headache causes clinical presentation",
  population: "unspecified", populationQuote: null, specialties: ["internal medicine"], keywords: ["general medicine"],
  bookIds: [], bookRestriction: "none", bookRestrictionQuote: null, sourceTypes: [], needsClarification: false, clarificationQuestion: null
};
const book = bookCatalog.find((book) => book.bookId === "harrison-internal-medicine")!;
let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;
beforeEach(() => {
  vi.clearAllMocks();
  config.AZURE_SEARCH_SEMANTIC_CONFIGURATION = undefined;
  planner.mockResolvedValue(plan);
  fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => vi.unstubAllGlobals());

describe("one planned, metadata-aware hybrid retrieval", () => {
  it("uses indexed multi-label metadata and one lexical/vector request; semantic remains opt-in", async () => {
    fetcher.mockResolvedValueOnce(Response.json({ value: [{ chunk_id: "a", title: "A renamed book title", chunk: "This readable passage explains several clinical mechanisms and findings that can be studied in the medical literature.", ...indexedMetadata(book) }] }));
    const result = await retrieveBooks(request, new AbortController().signal);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(body).toMatchObject({ search: `${request.question}\n${plan.searchQuery}`, queryType: "simple", top: 50, vectorFilterMode: "preFilter", scoringProfile: "medical-metadata", vectorQueries: [{ kind: "text", k: 50, fields: "text_vector" }] });
    expect(body.searchFields).toContain("specialties");
    expect(body.scoringParameters).toContain("specialtyTags:internal medicine");
    expect(body.select.split(",")).not.toContain("text_vector");
    expect(body.filter).not.toContain("population_scope ne");
    expect(result.evidence[0]).toMatchObject({ bookId: book.bookId, populationScope: "adult-focused", keywords: book.keywords });
  });

  it.each([
    ["adult", "population_scope ne 'pediatric'"],
    ["pediatric", "population_scope ne 'adult-only'"],
    ["mixed", null], ["unspecified", null]
  ] as const)("keeps %s population eligibility separate from specialty preferences", (population, filter) => {
    const body = searchRequest(request, { ...plan, population, specialties: ["physiotherapy", "rehabilitation"] });
    expect(body.filter.includes("population_scope ne")).toBe(filter !== null);
    if (filter) expect(body.filter).toContain(filter);
    expect(body.filter).not.toContain("specialties");
    expect(body.scoringParameters).toContain("specialtyTags:physiotherapy,rehabilitation");
  });

  it("only restricts books when requested, not when merely preferred", () => {
    const preferred = { ...plan, bookIds: [book.bookId], bookRestriction: "prefer" as const };
    expect(searchRequest(request, preferred).filter).not.toContain("search.in");
    expect(searchRequest(request, { ...preferred, bookRestriction: "only" }).filter).toContain(`search.in(book_id, '${book.bookId}', ',')`);
  });

  it("does not search or generate an answer after a clarification or planner failure", async () => {
    planner.mockResolvedValueOnce({ ...plan, needsClarification: true, clarificationQuestion: "Which condition does 'it' refer to?" });
    expect((await retrieveBooks({ ...request, question: "What about it?" }, new AbortController().signal)).evidence).toEqual([]);
    planner.mockRejectedValueOnce(new Error("Planning unavailable"));
    await expect(retrieveBooks(request, new AbortController().signal)).rejects.toThrow("Planning unavailable");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not recover with a second broad query on search failure", async () => {
    fetcher.mockResolvedValueOnce(new Response("", { status: 503 }));
    await expect(retrieveBooks(request, new AbortController().signal)).rejects.toThrow("unavailable");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects legacy results without indexed metadata rather than guessing from titles", async () => {
    fetcher.mockResolvedValueOnce(Response.json({ value: [{ chunk_id: "a", title: book.filename, chunk: "Clinical content" }] }));
    await expect(retrieveBooks(request, new AbortController().signal)).rejects.toThrow();
  });

  it("enables semantic ranking only when explicitly configured", () => {
    config.AZURE_SEARCH_SEMANTIC_CONFIGURATION = "books-semantic";
    expect(searchRequest(request, plan)).toMatchObject({ queryType: "semantic", semanticConfiguration: "books-semantic" });
  });
});
