import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest } from "@/lib/contract";
vi.mock("@api/server/config", () => ({ getConfig: () => ({ AZURE_OPENAI_CHAT_DEPLOYMENT: "test-luna", AZURE_OPENAI_ENDPOINT: "https://model.example.test", AZURE_OPENAI_API_KEY: "offline-dummy-key" }) }));
import { plannerRequest, planQuery, validatePlan, type QueryPlan } from "@api/server/query-planner";

const request: ChatRequest = { question: "Discuss knee rehabilitation", includeWeb: false, history: [] };
const plan: QueryPlan = { standaloneQuestion: request.question, searchQuery: "knee rehabilitation physiotherapy physical therapy", population: "unspecified", populationQuote: null, specialties: ["physiotherapy", "rehabilitation"], keywords: ["knee", "physical therapy"], bookIds: [], bookRestriction: "none", bookRestrictionQuote: null, sourceTypes: [], needsClarification: false, clarificationQuestion: null };
let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;
beforeEach(() => { fetcher = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", fetcher); });
afterEach(() => vi.unstubAllGlobals());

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
