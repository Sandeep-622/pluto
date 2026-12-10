import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest } from "@/lib/contract";
vi.mock("@api/server/config", () => ({ getConfig: () => ({ AZURE_OPENAI_CHAT_DEPLOYMENT: "test-luna", AZURE_OPENAI_ENDPOINT: "https://model.example.test", AZURE_OPENAI_API_KEY: "offline-dummy-key", AZURE_SEARCH_ENDPOINT: "https://search.example.test", AZURE_SEARCH_INDEX: "books", AZURE_SEARCH_API_VERSION: "test", AZURE_SEARCH_API_KEY: "offline-search-key" }) }));
import { plannerRequest, planQuery, validatePlan, type QueryPlan } from "@api/server/query-planner";
import { retrieveBooks } from "@api/server/search";
import { bookCatalog, indexedMetadata } from "@api/server/book-catalog";

const request: ChatRequest = { question: "Discuss knee rehabilitation", includeWeb: false, history: [] };
const plan: QueryPlan = { standaloneQuestion: request.question, searchQuery: "knee rehabilitation physiotherapy physical therapy", population: "unspecified", populationQuote: null, specialties: ["physiotherapy", "rehabilitation"], keywords: ["knee", "physical therapy"], bookIds: [], bookRestriction: "none", bookRestrictionQuote: null, sourceTypes: [], needsClarification: false, clarificationQuestion: null };
let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;
beforeEach(() => { fetcher = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", fetcher); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function reply(value: unknown = plan, status = "completed") {
  return Response.json({ id: "resp_offline", object: "response", created_at: 1, status, output: [{ id: "msg_offline", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(value), annotations: [] }] }], usage: { input_tokens: 123, output_tokens: 45, total_tokens: 168 } });
}

describe("structured medical query planning", () => {
  it("uses a strict schema without tools/storage and counts planner tokens", async () => {
    fetcher.mockResolvedValueOnce(reply());
    const usage = vi.fn();
    expect(await planQuery(request, new AbortController().signal, usage)).toEqual(plan);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ model: "test-luna", store: false, max_output_tokens: 2400, text: { format: { type: "json_schema", strict: true } } });
    expect(body.tools).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(usage).toHaveBeenCalledWith({ inputTokens: 123, outputTokens: 45 });
  });

  it("supplies bounded book context for semantic follow-ups but no previous web answer", () => {
    const result = plannerRequest({ ...request, question: "Explain the second point", history: [
      { role: "user", content: "Headache in a 6 month old", includeWeb: false },
      { role: "assistant", content: "A book explanation [B1]", includeWeb: false },
      { role: "assistant", content: "Private old web explanation", includeWeb: true }
    ] });
    expect(result.input).toContain("6 month old");
    expect(result.input).toContain("A book explanation");
    expect(result.input).not.toContain("Private old web");
    expect(result.instructions).toContain("A fresh topic starts with unspecified population");
    expect(result.instructions).toContain("Preserve all explicit facts, units, negations");
  });
  it("uses mixed assistant context only for combined-mode follow-ups, never as patient facts or book-only context", () => {
    const history: ChatRequest["history"] = [
      { role: "user", content: "Explain treatment options", includeWeb: true },
      { role: "assistant", content: "First option. Second option. [B1] [W1]", includeWeb: true }
    ];
    const combined = plannerRequest({ ...request, question: "Explain the second option", includeWeb: true, answerFormat: "combined", history });
    expect(combined.input).toContain("First option. Second option.");
    expect(combined.instructions).toContain("Only user-authored statements establish age");
    expect(plannerRequest({ ...request, question: "Explain the second option", history }).input).not.toContain("First option. Second option.");
  });

  it("supplies bounded disease-overview expansion instructions without rewriting the user's question or requesting tools", () => {
    const question = "What is asthma?";
    const result = plannerRequest({ ...request, question });
    expect(JSON.parse(result.input).currentQuestion).toBe(question);
    expect(result.instructions).toContain("up to three closely related evidence-seeking facets");
    expect(result.instructions).toContain("treatment/management and medicines");
    expect(result.instructions).toContain("cure versus long-term control");
    expect(result.instructions).toContain("Keep standaloneQuestion faithful");
    expect(result.instructions).toContain("not new patient facts");
    expect(result.instructions).toContain("Do not broaden narrow questions");
    expect(result).not.toHaveProperty("tools");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("uses overview context in the existing single hybrid request without introducing population or book exclusions", async () => {
    const overview = { ...request, question: "What is asthma?" };
    const overviewPlan: QueryPlan = {
      ...plan, standaloneQuestion: overview.question,
      searchQuery: "What is asthma? asthma overview treatment management medicines long-term control",
      specialties: ["internal medicine"], keywords: ["asthma", "treatment", "long-term control"]
    };
    fetcher.mockResolvedValueOnce(reply(overviewPlan)).mockResolvedValueOnce(Response.json({ value: [{
      chunk_id: "overview-chunk", title: "Clinical Medicine.pdf",
      chunk: "A synthetic book excerpt supplies enough readable source material for this offline retrieval integration check. It makes no clinical treatment claims.",
      ...indexedMetadata(bookCatalog.find((book) => book.bookId === "100-cases-clinical-medicine")!)
    }] }));
    const result = await retrieveBooks(overview, new AbortController().signal);
    expect(result.plan).toEqual(overviewPlan);
    expect(result.evidence).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const search = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(search.search).toContain(overview.question);
    expect(search.search).toContain("treatment management medicines long-term control");
    expect(search.filter).not.toContain("search.in");
    expect(search.filter).not.toContain("population_scope ne");
    expect(search.vectorQueries).toHaveLength(1);
  });

  it("retrieves once when the live headache plan supplies book IDs with no source preference", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const headache = { ...request, question: "What do the indexed books explain about the causes of headache?" };
    const livePlan: QueryPlan = {
      standaloneQuestion: "What causes headache, according to the indexed medical books?",
      searchQuery: "Causes and differential diagnosis of headache; primary headache disorders (migraine, tension-type, cluster) and secondary headache causes.",
      population: "unspecified", populationQuote: null,
      specialties: ["neurology", "clinical medicine", "internal medicine", "emergency medicine"],
      keywords: ["headache causes", "headache differential diagnosis", "primary headache", "secondary headache", "migraine", "tension-type headache", "cluster headache", "intracranial causes"],
      bookIds: ["harrison-internal-medicine", "rosen-emergency-medicine", "100-cases-clinical-medicine", "ghai-pediatrics"],
      bookRestriction: "none", bookRestrictionQuote: null, sourceTypes: ["textbook", "review"], needsClarification: false, clarificationQuestion: null
    };
    fetcher.mockResolvedValueOnce(reply(livePlan)).mockResolvedValueOnce(Response.json({ value: [{
      chunk_id: "headache-chunk", title: "Clinical Medicine.pdf",
      chunk: "A readable synthetic medical passage provides supporting context for the headache question and describes a differential diagnosis.",
      ...indexedMetadata(bookCatalog.find((book) => book.bookId === "100-cases-clinical-medicine")!)
    }] }));
    const usage = vi.fn();
    const result = await retrieveBooks(headache, new AbortController().signal, usage);
    expect(result.plan).toEqual({ ...livePlan, bookIds: [] });
    expect(result.evidence).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const search = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(search.filter).not.toContain("search.in");
    expect(search.filter).not.toContain("population_scope ne");
    expect(search.scoringParameters).toContain("bookTags:__no_preference__");
    expect(usage).toHaveBeenCalledWith({ inputTokens: 123, outputTokens: 45 });
    expect(warning).toHaveBeenCalledWith("Query planner supplied unused book preferences; discarded", { count: 4 });
  });

  it.each(["prefer", "only"] as const)("still rejects an empty explicit %s book selection", (bookRestriction) => {
    expect(() => validatePlan({ ...plan, bookRestriction }, request)).toThrow("inconsistent source restrictions");
  });

  it("keeps explicit valid book preferences and hard restrictions", () => {
    const only = { ...request, question: "Use only Ghai for causes of headache in children" };
    const restriction = { ...plan, bookRestriction: "only" as const, bookIds: ["ghai-pediatrics"], bookRestrictionQuote: only.question };
    expect(validatePlan(restriction, only)).toEqual(restriction);
    const preference = { ...plan, bookRestriction: "prefer" as const, bookIds: ["ghai-pediatrics"] };
    expect(validatePlan(preference, { ...request, question: "What does Ghai say about headache?" })).toEqual(preference);
  });

  it("logs provider diagnostics without recording the query, key or response body", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      fetcher.mockResolvedValueOnce(Response.json({ error: { message: "Sensitive provider response", type: "invalid_request_error", code: "invalid_json_schema", param: "text.format" } }, { status: 400, headers: { "x-request-id": "offline-request" } }));
      await expect(planQuery(request, new AbortController().signal)).rejects.toThrow();
      expect(logged).toHaveBeenCalledWith("Query planning failed", expect.objectContaining({ status: 400, code: "invalid_json_schema", requestId: "offline-request" }));
      expect(JSON.stringify(logged.mock.calls)).not.toContain("Sensitive provider response");
      expect(JSON.stringify(logged.mock.calls)).not.toContain(request.question);
      expect(JSON.stringify(logged.mock.calls)).not.toContain("offline-dummy-key");
    } finally { logged.mockRestore(); }
  });

  it("logs validation paths and the Azure request ID without recording the malformed plan", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const body = await reply({ searchQuery: "Sensitive generated plan" }).json();
    fetcher.mockResolvedValueOnce(Response.json(body, { headers: { "apim-request-id": "azure-plan-request" } }));
    await expect(planQuery(request, new AbortController().signal)).rejects.toThrow();
    expect(logged).toHaveBeenCalledWith("Query planning failed", expect.objectContaining({ requestId: "azure-plan-request", issues: expect.arrayContaining([{ path: ["standaloneQuestion"], code: "invalid_type" }]) }));
    expect(JSON.stringify(logged.mock.calls)).not.toContain("Sensitive generated plan");
  });

  it("requires exact user-authored provenance for hard population and source restrictions", () => {
    const followUp = { ...request, question: "Explain treatment", history: [{ role: "user" as const, content: "Headache in a 6 month old", includeWeb: false }] };
    expect(validatePlan({ ...plan, population: "pediatric", populationQuote: "Headache in a 6 month old" }, followUp).population).toBe("pediatric");
    expect(() => validatePlan({ ...plan, population: "adult", populationQuote: request.question }, request)).toThrow("hard population");
    expect(() => validatePlan({ ...plan, population: "pediatric", populationQuote: "not children" }, { ...request, question: "not children" })).toThrow("hard population");
    expect(() => validatePlan({ ...plan, population: "adult", populationQuote: "40-year-old" }, request)).toThrow("ungrounded patient");
    expect(() => validatePlan({ ...plan, population: "adult", populationQuote: "An assistant-only age" }, { ...request, history: [{ role: "assistant", content: "An assistant-only age", includeWeb: false }] })).toThrow("ungrounded patient");
    expect(() => validatePlan({ ...plan, bookRestriction: "only", bookIds: ["ghai-pediatrics"], bookRestrictionQuote: "Only Ghai" }, request)).toThrow("ungrounded source");
    expect(() => validatePlan({ ...plan, bookIds: ["invented-book"], bookRestriction: "prefer" }, request)).toThrow("unknown book");
  });

  it("rejects executable filter extras, delimiter injection and inconsistent clarification", () => {
    expect(() => validatePlan({ ...plan, filter: "population_scope eq 'pediatric'" }, request)).toThrow();
    expect(() => validatePlan({ ...plan, keywords: ["cardiology,evil:value"] }, request)).toThrow();
    expect(() => validatePlan({ ...plan, needsClarification: true }, request)).toThrow("clarification");
  });

  it("keeps medical keyword punctuation, normalizes/deduplicates tags, and never promotes them into filter syntax", () => {
    expect(validatePlan({ ...plan, keywords: ["Crohn's disease", "B12/folate", "type 2 diabetes (T2DM)", "B12/folate"] }, request).keywords).toEqual(["crohn's disease", "b12/folate", "type 2 diabetes (t2dm)"]);
  });

  it("rejects a quoted old child's population when the current user explicitly changes age", () => {
    const changed = { ...request, question: "Now explain headache in a 40-year-old", history: [{ role: "user" as const, content: "Headache in a 6 month old", includeWeb: false }] };
    expect(() => validatePlan({ ...plan, population: "pediatric", populationQuote: "Headache in a 6 month old" }, changed)).toThrow("contradicted the current question");
  });

  it("truncates over-limit soft preference arrays instead of failing query planning", () => {
    const oversized = {
      ...plan,
      specialties: ["neurology", "internal medicine", "emergency medicine", "clinical medicine", "pediatrics", "cardiology"],
      keywords: Array.from({ length: 14 }, (_, i) => `symptom ${i + 1}`)
    };
    const validated = validatePlan(oversized, request);
    expect(validated.specialties).toHaveLength(4);
    expect(validated.keywords).toHaveLength(10);
  });

  it("retries transient 429 responses from Azure AI Search before succeeding", async () => {
    fetcher
      .mockResolvedValueOnce(reply())
      .mockResolvedValueOnce(new Response("Too Many Requests", { status: 429 }))
      .mockResolvedValueOnce(Response.json({ value: [{
        chunk_id: "retry-chunk", title: "Clinical Medicine.pdf",
        chunk: "A synthetic book excerpt supplies enough readable source material after a transient rate-limit retry.",
        ...indexedMetadata(bookCatalog.find((book) => book.bookId === "100-cases-clinical-medicine")!)
      }] }));
    const result = await retrieveBooks(request, new AbortController().signal);
    expect(result.evidence).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("fails visibly without retry/fallback for incomplete, malformed or refused responses", async () => {
    fetcher.mockResolvedValueOnce(reply(plan, "incomplete"));
    await expect(planQuery(request, new AbortController().signal)).rejects.toThrow("Query planning");
    fetcher.mockResolvedValueOnce(reply({ searchQuery: "not a complete plan" }));
    const usage = vi.fn();
    await expect(planQuery(request, new AbortController().signal, usage)).rejects.toThrow();
    expect(usage).toHaveBeenCalledWith({ inputTokens: 123, outputTokens: 45 });
    fetcher.mockResolvedValueOnce(Response.json({ id: "resp_refusal", status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "Cannot plan" }] }] }));
    await expect(planQuery(request, new AbortController().signal)).rejects.toThrow("Query planning");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
