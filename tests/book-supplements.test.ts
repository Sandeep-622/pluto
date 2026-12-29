import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { bookCatalog, indexedMetadata } from "@api/server/book-catalog";
import { planQuery, type QueryPlan } from "@api/server/query-planner";
import type { BookVisual, ChatEvent } from "@pluto/shared/contract";
import { applyChatEventToSections, bookVisualSchema, sectionStateSchema } from "@pluto/shared/contract";
import { boundedVisualSections } from "@pluto/shared/messages";
import type { BookReleaseRegistry } from "@api/server/book-releases";

const config = vi.hoisted(() => ({
  ENABLE_BOOK_VISUALS: "true", ENABLE_BOOK_OCR_EVIDENCE: "true",
  BOOK_SUPPLEMENT_RELEASE: "a".repeat(64), BOOK_SUPPLEMENT_SOURCE_SHA256: "b".repeat(64),
  BOOK_SUPPLEMENT_BOOK_ID: "khanna-dermatology-std", BOOK_SUPPLEMENT_INDEX: "supplements",
  BOOK_VISUAL_MIN_COSINE_SIMILARITY: 0.8, AZURE_OPENAI_ENDPOINT: "https://model.example.test",
  AZURE_OPENAI_EMBEDDING_DEPLOYMENT: "embedding", AZURE_OPENAI_API_KEY: "test",
  AZURE_SEARCH_ENDPOINT: "https://search.example.test", AZURE_SEARCH_API_KEY: "test",
  AZURE_SEARCH_API_VERSION: "test", AZURE_SEARCH_INDEX: "native",
  AZURE_OPENAI_CHAT_DEPLOYMENT: "fixture",
  BOOK_VISUAL_RELEVANCE_METHOD: "cosine-vector-debug-v1" as "cosine-vector-debug-v1" | "caption-relevance-v2",
  BOOK_SUPPLEMENT_REGISTRY: undefined as BookReleaseRegistry | undefined
}));
vi.mock("@api/server/config", () => ({ getConfig: () => config }));
vi.mock("@api/server/query-planner", () => ({ planQuery: vi.fn(async () => plan) }));
import { retrieveSupplements } from "@api/server/book-supplements";
import { retrieveBooks } from "@api/server/search";
import { withBookVisuals } from "@api/server/chat";
import { selectEvidence, citedBookSources } from "@api/server/evidence";

const book = bookCatalog.find((book) => book.bookId === "khanna-dermatology-std")!;
const plan: QueryPlan = {
  standaloneQuestion: "Explain the synthetic fixture", searchQuery: "synthetic fixture",
  population: "unspecified", populationQuote: null, specialties: ["dermatology"], keywords: ["skin"],
  bookIds: [], bookRestriction: "none", bookRestrictionQuote: null, sourceTypes: [],
  needsClarification: false, clarificationQuestion: null
};
const text = "This synthetic reviewed prose passage describes a fictional source for an engineering test, and is not medical advice or a real book quotation.";
const common = {
  ...indexedMetadata(book), id: "c".repeat(64), release_id: config.BOOK_SUPPLEMENT_RELEASE,
  source_sha256: config.BOOK_SUPPLEMENT_SOURCE_SHA256, allowed_audience: "all_authenticated",
  title: "Synthetic fixture", edition: "unknown", physical_page: 25, "@search.score": 0.03
};
function vectorDebug(similarity: number) {
  return { vectors: { subscores: { vectors: [{ text_vector: { searchScore: 0.8, vectorSimilarity: similarity } }] } } };
}
const visualRecord = { ...common, record_type: "visual", review_status: "retrieval-approved",
  kind: "figure", caption: "Synthetic figure", thumbnail_sha256: "d".repeat(64), display_sha256: "e".repeat(64),
  "@search.documentDebugInfo": vectorDebug(0.9) };
const proseRecord = { ...common, id: "f".repeat(64), record_type: "ocr_passage", review_status: "evidence-approved", chunk: text };
const visual: BookVisual = {
  assetId: common.id, releaseId: common.release_id, sourceSha256: common.source_sha256,
  bookId: book.bookId, sourceId: "B2", title: common.title, edition: "unknown",
  physicalPage: 25, kind: "figure", caption: "Synthetic figure"
};
let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;
beforeEach(() => {
  vi.mocked(planQuery).mockClear();
  config.ENABLE_BOOK_VISUALS = "true";
  config.ENABLE_BOOK_OCR_EVIDENCE = "true";
  config.BOOK_SUPPLEMENT_REGISTRY = undefined;
  config.BOOK_VISUAL_RELEVANCE_METHOD = "cosine-vector-debug-v1";
  fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).includes("/embeddings")) return Response.json({
      model: "text-embedding-3-small", data: [{ embedding: Array(1536).fill(0.01) }], usage: { prompt_tokens: 8 }
    });
    const body = JSON.parse(String(init?.body));
    return Response.json({ value: body.filter.includes("record_type eq 'visual'") ? [visualRecord] : [proseRecord] });
  });
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => vi.unstubAllGlobals());

describe("bounded reviewed supplement retrieval", () => {
  it.each([false, true])("uses one query-aware check and preserves independent prose when relevance fails=%s", async (fail) => {
    config.BOOK_VISUAL_RELEVANCE_METHOD = "caption-relevance-v2";
    const original = fetcher.getMockImplementation()!, usage = vi.fn();
    fetcher.mockImplementation(async (url, init) => {
      if (!String(url).endsWith("/responses")) return original(url, init);
      if (fail) return new Response("", { status: 503 });
      return Response.json({ status: "completed", usage: { input_tokens: 50, output_tokens: 20 },
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({
          matches: [{ id: visualRecord.id, source_refs: ["caption:0"] }]
        }) }] }] });
    });
    const result = await retrieveSupplements(plan, "eligibility", new AbortController().signal, usage);
    expect(result.visuals).toHaveLength(fail ? 0 : 1);
    expect(result.chunks).toHaveLength(1);
    expect(result.notice).toEqual(fail ? expect.stringMatching(/unavailable/) : undefined);
    expect(fetcher).toHaveBeenCalledTimes(4);
    if (!fail) expect(usage).toHaveBeenCalledWith({ inputTokens: 50, outputTokens: 20 });
  });

  function multiBook() {
    config.BOOK_SUPPLEMENT_REGISTRY = { schema_version: 1, books: {
      "khanna-dermatology-std": { release_id: common.release_id, source_sha256: common.source_sha256, min_cosine_similarity: 0.8,
        records_sha256: "3".repeat(64), review_sha256: "4".repeat(64), record_count: 5 },
      "pathoma-pathology": { release_id: "1".repeat(64), source_sha256: "2".repeat(64), min_cosine_similarity: 0.6,
        records_sha256: "5".repeat(64), review_sha256: "6".repeat(64), record_count: 5 }
    } };
    const other = bookCatalog.find((book) => book.bookId === "pathoma-pathology")!;
    return { ...visualRecord, ...indexedMetadata(other), release_id: "1".repeat(64), source_sha256: "2".repeat(64), id: "5".repeat(64) };
  }

  it("uses each book's cutoff, preserves cross-book hybrid order and caps globally without multiplying requests", async () => {
    const other = multiBook(), original = fetcher.getMockImplementation()!;
    const records = [
      { ...visualRecord, "@search.documentDebugInfo": vectorDebug(0.7) },
      { ...other, "@search.documentDebugInfo": vectorDebug(0.7) },
      { ...visualRecord, id: "6".repeat(64) },
      { ...other, id: "7".repeat(64) },
      { ...other, id: "8".repeat(64) }
    ];
    fetcher.mockImplementation(async (url, init) => String(init?.body).includes("record_type eq 'visual'") ? Response.json({ value: records }) : original(url, init));
    const result = await retrieveSupplements(plan, "eligibility", new AbortController().signal);
    expect(result.visuals.map((visual) => visual.assetId)).toEqual(records.slice(1, 4).map((record) => record.id));
    expect(fetcher).toHaveBeenCalledTimes(3);
    const filter = JSON.parse(String(fetcher.mock.calls[1][1]?.body)).filter;
    expect(filter).toContain("book_id eq 'pathoma-pathology'");
    expect(filter).toContain(`source_sha256 eq '${"2".repeat(64)}'`);
    expect(filter).toContain(" or ");
    expect(result.chunks).toHaveLength(1);
  });

  it("intersects an explicit requested book before embedding and rejects active-but-excluded provider results", async () => {
    const other = multiBook(), original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, init) => String(init?.body).includes("record_type eq 'visual'") ? Response.json({ value: [other] }) : original(url, init));
    const result = await retrieveSupplements({ ...plan, bookRestriction: "only", bookIds: [book.bookId] }, "eligibility", new AbortController().signal);
    expect(result.visuals).toEqual([]);
    expect(result.chunks).toHaveLength(1);
    expect(result.notice).toMatch(/unavailable/);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).filter).not.toContain("pathoma-pathology");
  });

  it("does not lose valid prose when an approved visual is incomplete", async () => {
    const original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, init) => String(init?.body).includes("record_type eq 'visual'")
      ? Response.json({ value: [{ ...visualRecord, kind: null }] }) : original(url, init));
    const result = await retrieveSupplements(plan, "eligibility", new AbortController().signal);
    expect(result.visuals).toEqual([]);
    expect(result.chunks).toHaveLength(1);
    expect(result.notice).toMatch(/unavailable/);
  });

  it.each([false, true])("packs actual reviewed OCR with native availability=%s using one planner", async (nativeAvailable) => {
    const original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, init) => String(url).includes("/indexes/native/")
      ? Response.json({ value: nativeAvailable ? [{ ...indexedMetadata(book), chunk_id: "native-1", title: book.filename,
        chunk: "Native material describes a deliberately unrelated engineering fixture, containing enough readable context to exercise the existing bounded excerpt selection." }] : [] })
      : original(url, init));
    const result = await retrieveBooks({ question: plan.standaloneQuestion, includeWeb: false, history: [] }, new AbortController().signal);
    expect(planQuery).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(result.evidence.some((item) => item.text === text && item.physicalPage === 25)).toBe(true);
    expect(result.evidence.length).toBeLessThanOrEqual(3);
    expect(result.evidence.some((item) => item.text === visual.caption)).toBe(false);
    if (nativeAvailable) expect(result.evidence[0].text).toMatch(/^Native material/);
  });

  it("adds no external calls when disabled or excluded by an explicit book restriction", async () => {
    await retrieveSupplements({ ...plan, bookRestriction: "only", bookIds: ["ghai-pediatrics"] }, "eligibility", new AbortController().signal);
    config.ENABLE_BOOK_VISUALS = "false";
    config.ENABLE_BOOK_OCR_EVIDENCE = "false";
    expect(await retrieveSupplements(plan, "eligibility", new AbortController().signal)).toEqual({ chunks: [], visuals: [] });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("shares one compatible query vector across two filtered searches and keeps labels out of prose", async () => {
    const usage = vi.fn();
    const result = await retrieveSupplements(plan, "population_scope ne 'pediatric'", new AbortController().signal, usage);
    expect(fetcher).toHaveBeenCalledTimes(3);
    const searches = fetcher.mock.calls.slice(1).map(([, init]) => JSON.parse(String(init?.body)));
    expect(searches[0].vectorQueries).toEqual(searches[1].vectorQueries);
    expect(searches[0].debug).toBe("vector");
    expect(searches[1]).not.toHaveProperty("debug");
    for (const search of searches) {
      expect(search.top).toBe(12);
      expect(search.filter).toContain("population_scope ne 'pediatric'");
      expect(search.filter).toContain(`release_id eq '${common.release_id}'`);
      expect(search.filter).toContain("allowed_audience eq 'all_authenticated'");
    }
    expect(usage).toHaveBeenCalledWith({ inputTokens: 8, outputTokens: 0 });
    expect(result.chunks.map((chunk) => chunk.chunk)).toEqual([text]);
    expect(result.visuals[0]).not.toHaveProperty("chunk");
    const evidence = selectEvidence(result.chunks);
    expect(evidence[0]).toMatchObject({ physicalPage: 25, sourceSha256: common.source_sha256 });
    expect(citedBookSources("[B1]", evidence)[0]).toMatchObject({ physicalPage: 25 });
  });

  it("preserves independently retrieved prose but reports a visual failure", async () => {
    const original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, init) => String(init?.body).includes("record_type eq 'visual'")
      ? new Response("", { status: 503 }) : original(url, init));
    const result = await retrieveSupplements(plan, "eligibility", new AbortController().signal);
    expect(result.chunks).toHaveLength(1);
    expect(result.visuals).toEqual([]);
    expect(result.notice).toMatch(/unavailable/);
  });

  it.each([
    { ...proseRecord, review_status: "retrieval-approved" },
    { ...proseRecord, release_id: "0".repeat(64) },
    { ...proseRecord, population_scope: "adult-only" }
  ])("rejects unapproved, wrong-release or mismatched metadata returned by the provider", async (record) => {
    const original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, init) => String(init?.body).includes("record_type eq 'ocr_passage'")
      ? Response.json({ value: [record] }) : original(url, init));
    const result = await retrieveSupplements(plan, "eligibility", new AbortController().signal);
    expect(result.chunks).toEqual([]);
    expect(result.visuals).toHaveLength(1);
    expect(result.notice).toMatch(/unavailable/);
  });

  it("separates equal-RRF matches by cosine and keeps hybrid order among eligible images", async () => {
    const records = [0.2, 0.85, 0.99, 0.8, 0.95].map((similarity, index) => ({
      ...visualRecord, id: String(index + 1).repeat(64), "@search.score": 0.033333335,
      "@search.documentDebugInfo": vectorDebug(similarity)
    }));
    const original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, init) => String(init?.body).includes("record_type eq 'visual'")
      ? Response.json({ value: records }) : original(url, init));
    const result = await retrieveSupplements(plan, "eligibility", new AbortController().signal);
    expect(result.visuals.map((item) => item.assetId)).toEqual(records.slice(1, 4).map((item) => item.id));
    expect(result.chunks).toHaveLength(1);
    expect(result.notice).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it.each([
    { rrf: 100, cosine: 0.2, expected: 0 },
    { rrf: 0.001, cosine: 0.9, expected: 1 }
  ])("does not use fused score $rrf as relevance confidence", async ({ rrf, cosine, expected }) => {
    const original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, init) => String(init?.body).includes("record_type eq 'visual'")
      ? Response.json({ value: [{ ...visualRecord, "@search.score": rrf, "@search.documentDebugInfo": vectorDebug(cosine) }] })
      : original(url, init));
    const result = await retrieveSupplements(plan, "eligibility", new AbortController().signal);
    expect(result.visuals).toHaveLength(expected);
    expect(result.chunks).toHaveLength(1);
    expect(result.notice).toBeUndefined();
  });

  it.each([{ vectors: [] }, { vectors: [{}] }, { vectors: [{ text_vector: null }] }])("excludes lexical-only matches without claiming provider failure", async ({ vectors }) => {
    const original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, init) => String(init?.body).includes("record_type eq 'visual'")
      ? Response.json({ value: [{ ...visualRecord, "@search.documentDebugInfo": { vectors: { subscores: { vectors } } } }] })
      : original(url, init));
    const result = await retrieveSupplements(plan, "eligibility", new AbortController().signal);
    expect(result.visuals).toEqual([]);
    expect(result.chunks).toHaveLength(1);
    expect(result.notice).toBeUndefined();
  });

  it("keeps eligible images when another hybrid result has a null vector contribution", async () => {
    const original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, init) => String(init?.body).includes("record_type eq 'visual'")
      ? Response.json({ value: [
        { ...visualRecord, id: "6".repeat(64), "@search.documentDebugInfo": {
          vectors: { subscores: { vectors: [{ text_vector: null }] } }
        } },
        visualRecord
      ] }) : original(url, init));
    const result = await retrieveSupplements(plan, "eligibility", new AbortController().signal);
    expect(result.visuals.map((item) => item.assetId)).toEqual([visualRecord.id]);
    expect(result.chunks).toHaveLength(1);
    expect(result.notice).toBeUndefined();
  });

  it.each([
    { debug: undefined },
    { debug: { vectors: { subscores: { vectors: [{ text_vector: { searchScore: 1 } }] } } } },
    { debug: vectorDebug(1.1) },
    { debug: { vectors: { subscores: { vectors: [{ other_vector: { vectorSimilarity: 0.99 } }] } } } },
    { debug: { vectors: { subscores: { vectors: [{ text_vector: { vectorSimilarity: "0.99" } }] } } } },
    { debug: { vectors: { subscores: { vectors: [{}, {}] } } } }
  ])("reports missing or incompatible similarity data without dropping independent prose", async ({ debug }) => {
    const original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, init) => String(init?.body).includes("record_type eq 'visual'")
      ? Response.json({ value: [{ ...visualRecord, "@search.documentDebugInfo": debug }] }) : original(url, init));
    const result = await retrieveSupplements(plan, "eligibility", new AbortController().signal);
    expect(result.visuals).toEqual([]);
    expect(result.chunks).toHaveLength(1);
    expect(result.notice).toMatch(/unavailable/);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("fails visibly without retrying incompatible embeddings and preserves cancellation", async () => {
    fetcher.mockResolvedValueOnce(Response.json({ model: "wrong-model", data: [] }));
    expect((await retrieveSupplements(plan, "eligibility", new AbortController().signal)).notice).toMatch(/unavailable/);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const controller = new AbortController();
    controller.abort(new Error("Cancelled"));
    fetcher.mockRejectedValueOnce(controller.signal.reason);
    await expect(retrieveSupplements(plan, "eligibility", controller.signal)).rejects.toThrow("Cancelled");
  });
});

describe("visual citations, persistence and combined limits", () => {
  it("preserves separate book/release identities through shared direct/group events and history", () => {
    const events: ChatEvent[] = [], other = {
      ...visual, bookId: "pathoma-pathology", releaseId: "1".repeat(64), assetId: "2".repeat(64), title: "Other synthetic fixture"
    };
    const emit = withBookVisuals((event) => events.push(event), "books", [], [visual, other]);
    emit({ type: "sources", section: "books", sources: [] });
    const saved = events.reduce(applyChatEventToSections, []).map((section) => sectionStateSchema.parse(JSON.parse(JSON.stringify(section))));
    expect(saved[0].bookVisuals?.map((item) => [item.bookId, item.releaseId, item.sourceId])).toEqual([
      [visual.bookId, visual.releaseId, "B1"], [other.bookId, other.releaseId, "B2"]
    ]);
  });
  it("adds server-assigned visual citations without treating captions as model evidence", () => {
    const events: ChatEvent[] = [];
    const candidate = { ...visual, sourceId: "B999" };
    const emit = withBookVisuals((event) => events.push(event), "combined", [], [candidate]);
    emit({ type: "sources", section: "combined", sources: [], images: Array(3).fill({ url: "https://images.example.com/photo.jpg", sourceUrl: "https://example.com/source" }) });
    const section = events.reduce(applyChatEventToSections, []);
    expect(section[0].bookVisuals?.[0].sourceId).toBe("B1");
    expect(section[0].sources[0]).toMatchObject({ id: "B1", physicalPage: 25 });
    expect(section[0].images).toHaveLength(2);
    expect(section[0].text).toBe("");
    expect(sectionStateSchema.parse(JSON.parse(JSON.stringify(section[0]))).bookVisuals).toHaveLength(1);
    expect(sectionStateSchema.parse({ kind: "books", text: "Old saved answer", sources: [], status: "complete" })).not.toHaveProperty("bookVisuals");
  });

  it("prioritizes book visuals and enforces three across legacy sections as well", () => {
    const sections = boundedVisualSections([
      { kind: "web", text: "", sources: [], status: "complete", images: Array(3).fill({ url: "https://example.com/i.jpg", sourceUrl: "https://example.com/" }) },
      { kind: "books", text: "", sources: [], status: "complete", bookVisuals: [visual, { ...visual, assetId: "0".repeat(64) }] }
    ]);
    expect(sections[0].images).toHaveLength(1);
    expect(sections[1].bookVisuals).toHaveLength(2);
    expect(bookVisualSchema.safeParse({ ...visual, token: "not-persistable" }).success).toBe(false);
    expect(bookVisualSchema.safeParse({ ...visual, assetId: "../other-container" }).success).toBe(false);
  });
});
