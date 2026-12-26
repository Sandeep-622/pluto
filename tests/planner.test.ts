import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest } from "@pluto/shared/contract";
vi.mock("@api/server/config", () => ({ getConfig: () => ({ AZURE_OPENAI_CHAT_DEPLOYMENT: "test-luna", AZURE_OPENAI_ENDPOINT: "https://model.example.test", AZURE_OPENAI_API_KEY: "offline-dummy-key", AZURE_SEARCH_ENDPOINT: "https://search.example.test", AZURE_SEARCH_INDEX: "books", AZURE_SEARCH_API_VERSION: "test", AZURE_SEARCH_API_KEY: "offline-search-key" }) }));
import { plannerRequest, planQuery, validatePlan, type QueryPlan } from "@api/server/query-planner";
import { retrieveBooks } from "@api/server/search";
import { bookCatalog, indexedMetadata } from "@api/server/book-catalog";

const request: ChatRequest = { question: "Discuss knee rehabilitation", includeWeb: false, history: [] };
const planFields = { standaloneQuestion: request.question, searchQuery: "knee rehabilitation physiotherapy physical therapy", population: "unspecified", specialties: ["physiotherapy", "rehabilitation"], keywords: ["knee", "physical therapy"], bookIds: [], bookRestriction: "none", sourceTypes: [], needsClarification: false, clarificationQuestion: null } satisfies Omit<QueryPlan, "populationQuote" | "bookRestrictionQuote">;
const plan = { ...planFields, populationSourceRef: null, bookRestrictionSourceRef: null };
const resolvedPlan: QueryPlan = { ...planFields, populationQuote: null, bookRestrictionQuote: null };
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
    expect(await planQuery(request, new AbortController().signal, usage)).toEqual(resolvedPlan);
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
    const overviewPlan = {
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
    expect(result.plan).toMatchObject({
      standaloneQuestion: overviewPlan.standaloneQuestion, searchQuery: overviewPlan.searchQuery,
      population: "unspecified", populationQuote: null, bookRestriction: "none", bookRestrictionQuote: null
    });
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
    const livePlan = {
      standaloneQuestion: "What causes headache, according to the indexed medical books?",
      searchQuery: "Causes and differential diagnosis of headache; primary headache disorders (migraine, tension-type, cluster) and secondary headache causes.",
      population: "unspecified", populationSourceRef: null,
      specialties: ["neurology", "clinical medicine", "internal medicine", "emergency medicine"],
      keywords: ["headache causes", "headache differential diagnosis", "primary headache", "secondary headache", "migraine", "tension-type headache", "cluster headache", "intracranial causes"],
      bookIds: ["harrison-internal-medicine", "rosen-emergency-medicine", "100-cases-clinical-medicine", "ghai-pediatrics"],
      bookRestriction: "none", bookRestrictionSourceRef: null, sourceTypes: ["textbook", "review"], needsClarification: false, clarificationQuestion: null
    };
    fetcher.mockResolvedValueOnce(reply(livePlan)).mockResolvedValueOnce(Response.json({ value: [{
      chunk_id: "headache-chunk", title: "Clinical Medicine.pdf",
      chunk: "A readable synthetic medical passage provides supporting context for the headache question and describes a differential diagnosis.",
      ...indexedMetadata(bookCatalog.find((book) => book.bookId === "100-cases-clinical-medicine")!)
    }] }));
    const usage = vi.fn();
    const result = await retrieveBooks(headache, new AbortController().signal, usage);
    expect(result.plan).toMatchObject({
      standaloneQuestion: livePlan.standaloneQuestion, searchQuery: livePlan.searchQuery,
      population: "unspecified", populationQuote: null, bookRestriction: "none", bookRestrictionQuote: null,
      bookIds: []
    });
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
    const restriction = { ...plan, bookRestriction: "only", bookIds: ["ghai-pediatrics"], bookRestrictionSourceRef: "current-question" };
    expect(validatePlan(restriction, only)).toEqual({ ...resolvedPlan, bookRestriction: "only", bookIds: ["ghai-pediatrics"], bookRestrictionQuote: only.question });
    const preference = { ...plan, bookRestriction: "prefer" as const, bookIds: ["ghai-pediatrics"] };
    expect(validatePlan(preference, { ...request, question: "What does Ghai say about headache?" })).toEqual({ ...resolvedPlan, bookRestriction: "prefer", bookIds: ["ghai-pediatrics"] });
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

  it("requires user-authored references and explicit facts for hard population and source restrictions", () => {
    const followUp = { ...request, question: "Explain treatment", history: [{ role: "user" as const, content: "Headache in a 6 month old", includeWeb: false }] };
    expect(validatePlan({ ...plan, population: "pediatric", populationSourceRef: "history:0" }, followUp).populationQuote).toBe("Headache in a 6 month old");
    expect(() => validatePlan({ ...plan, population: "adult", populationSourceRef: "current-question" }, request)).toThrow("hard population");
    expect(() => validatePlan({ ...plan, population: "pediatric", populationSourceRef: "current-question" }, { ...request, question: "not children" })).toThrow("hard population");
    expect(() => validatePlan({ ...plan, population: "adult" }, request)).toThrow("ungrounded patient");
    expect(() => validatePlan({ ...plan, bookRestriction: "only", bookIds: ["ghai-pediatrics"], bookRestrictionSourceRef: "current-question" }, request)).toThrow("ungrounded source");
    expect(() => validatePlan({ ...plan, bookRestriction: "only", bookIds: ["ghai-pediatrics"], bookRestrictionSourceRef: "current-question" }, { ...request, question: "Not only Ghai" })).toThrow("ungrounded source");
    expect(() => validatePlan({ ...plan, bookIds: ["invented-book"], bookRestriction: "prefer" }, request)).toThrow("unknown book");
  });

  it("resolves the figure request through the real planner SDK and existing book filter without copying a quote", async () => {
    const only = { ...request, question: "Use only Ali Dermatology Board Review. Show Figure 1-6 and explain telogen from the indexed text." };
    const figurePlan = { ...plan, standaloneQuestion: only.question, searchQuery: "telogen hair cycle Figure 1-6", bookRestriction: "only", bookIds: ["ali-dermatology-board-review"], bookRestrictionSourceRef: "current-question" };
    fetcher.mockResolvedValueOnce(reply(figurePlan)).mockResolvedValueOnce(Response.json({ value: [] }));
    const result = await retrieveBooks(only, new AbortController().signal);
    expect(result.plan.bookRestrictionQuote).toBe(only.question);
    expect(result.plan).not.toHaveProperty("bookRestrictionSourceRef");
    expect(fetcher).toHaveBeenCalledTimes(2);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    const properties = body.text.format.schema.properties;
    expect(properties.bookRestrictionQuote).toBeUndefined();
    expect(properties.populationQuote).toBeUndefined();
    expect(properties.bookRestrictionSourceRef).toEqual(expect.objectContaining({
      anyOf: [expect.objectContaining({ type: "string", enum: ["current-question"] }), { type: "null" }]
    }));
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).filter).toContain("search.in(book_id, 'ali-dermatology-board-review', ',')");
  });

  it("advertises only bounded user-message references, even when combined context includes assistant messages", () => {
    const combined: ChatRequest = { ...request, includeWeb: true, answerFormat: "combined", history: [
      { role: "user", content: "An old user message outside the window", includeWeb: false },
      { role: "assistant", content: "An old assistant answer outside the window", includeWeb: false },
      { role: "assistant", content: "Use only Ghai for this 40-year-old", includeWeb: true },
      { role: "user", content: "Headache in a 6 month old", includeWeb: true },
      { role: "assistant", content: "Earlier combined answer", includeWeb: true },
      { role: "user", content: "Use only Ghai", includeWeb: false },
      { role: "assistant", content: "Earlier book answer", includeWeb: false },
      { role: "user", content: "More user context", includeWeb: false }
    ] };
    const result = plannerRequest(combined);
    const input = JSON.parse(result.input);
    expect(input.currentQuestionRef).toBe("current-question");
    expect(input.recentConversation.map((turn: { sourceRef: string | null }) => turn.sourceRef)).toEqual([null, "history:1", null, "history:3", null, "history:5"]);
    expect(result.input).not.toContain("outside the window");
    const properties = result.text.format.schema.properties!;
    for (const field of ["populationSourceRef", "bookRestrictionSourceRef"]) {
      expect(properties).toHaveProperty(field, expect.objectContaining({
        anyOf: [expect.objectContaining({ enum: ["current-question", "history:1", "history:3", "history:5"] }), { type: "null" }]
      }));
    }
    expect(validatePlan({ ...plan, population: "pediatric", populationSourceRef: "history:1", bookRestriction: "only", bookIds: ["ghai-pediatrics"], bookRestrictionSourceRef: "history:3" }, combined)).toMatchObject({
      populationQuote: "Headache in a 6 month old", bookRestrictionQuote: "Use only Ghai"
    });
  });

  it.each(["populationSourceRef", "bookRestrictionSourceRef"] as const)("rejects unknown, assistant, excluded and copied-text values in %s without provider retries", async (field) => {
    const followUp: ChatRequest = { ...request, includeWeb: true, answerFormat: "combined", history: [
      { role: "user", content: "Use only Ghai for this 6 month old", includeWeb: false },
      { role: "assistant", content: "Use only Ghai for this 40-year-old", includeWeb: true }
    ] };
    const invalidRefs = ["history:1", "history:99", "invented-ref", followUp.history[0].content, JSON.stringify({ currentQuestion: followUp.question, recentConversation: [] })];
    for (const ref of invalidRefs) {
      fetcher.mockResolvedValueOnce(reply({ ...plan, [field]: ref }));
      await expect(planQuery(followUp, new AbortController().signal)).rejects.toThrow();
    }
    expect(fetcher).toHaveBeenCalledTimes(invalidRefs.length);
  });

  it("preserves source text exactly, including whitespace, and rejects retired quote fields", () => {
    const only = { ...request, question: "Use only Ali Dermatology Board Review.\n  Explain telogen." };
    const grounded = { ...plan, bookRestriction: "only", bookIds: ["ali-dermatology-board-review"], bookRestrictionSourceRef: "current-question" };
    expect(validatePlan(grounded, only).bookRestrictionQuote).toBe(only.question);
    expect(() => validatePlan({ ...grounded, bookRestrictionQuote: JSON.stringify({ currentQuestion: only.question, recentConversation: [] }) }, only)).toThrow();
    expect(() => validatePlan({ ...grounded, populationQuote: "An assistant-only age" }, only)).toThrow();
  });

  it("resolves the same bounded user text sent to the model rather than an unseen history suffix", () => {
    const followUp = { ...request, history: [
      { role: "user" as const, content: `${"Context ".repeat(250)}40-year-old`, includeWeb: false }
    ] };
    expect(() => validatePlan({ ...plan, population: "adult", populationSourceRef: "history:0" }, followUp)).toThrow("hard population");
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
    expect(() => validatePlan({ ...plan, population: "pediatric", populationSourceRef: "history:0" }, changed)).toThrow("contradicted the current question");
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
