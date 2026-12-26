import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkedOcrUrl, pollCaseOcr, submitCaseOcr } from "../apps/api/src/server/case-ocr";
import { caseMedicalSites, caseWebPayload, checkedMedicalUrl, researchCaseWeb } from "../apps/api/src/server/case-research";
import { caseModelPayload, runCaseModel } from "../apps/api/src/server/case-model";
import { getCaseProviders } from "../apps/api/src/server/case-config";
import { confirmCaseRevision } from "../apps/api/src/server/case-domain";
import { fixtureCasePlan, fixtureCaseProviders, fixtureDocumentAnswer } from "./fixtures/cases";
import type { CaseFile } from "@pluto/shared/cases-contract";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const file: CaseFile = { id: randomUUID(), kind: "photo", mime: "image/png", pages: 1, bytes: 100, sha256: "a".repeat(64) };
const revision = confirmCaseRevision([{ id: `${file.id}:1`, fileId: file.id, page: 1, text: "Hb 8.5 g/dL", handwritten: false, words: [] }], [{ id: `${file.id}:1`, text: "Hb 8.5 g/dL" }]);
const operation = `${fixtureCaseProviders.CASE_OCR_ENDPOINT}/documentintelligence/documentModels/prebuilt-read/analyzeResults/abc`;
const webBudget = { inputRemaining: 31800, outputRemaining: 7850 };
function webResponse() {
  const url = "https://www.nhs.uk/conditions/iron-deficiency-anaemia/";
  const text = "Synthetic cited medical research.";
  const call = { type: "web_search_call", status: "completed", action: { type: "search", sources: [{ type: "url", url }] } };
  const content = { type: "output_text", text, annotations: [{ type: "url_citation", title: "Synthetic NHS reference", url, start_index: 0, end_index: text.length }] };
  const raw = { status: "completed", output: [call, { type: "message", content: [content] }],
    usage: { input_tokens: 200, output_tokens: 150 }, tool_usage: { web_search: { num_requests: 1 } } };
  return { raw, call, content };
}
describe("bounded OCR and trusted medical-web adapters", () => {
  it("defaults to no monetary enforcement without requiring daily limits or a pricing snapshot", () => {
    const { rates, ...settings } = fixtureCaseProviders;
    for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, String(value));
    vi.stubEnv("CASE_ENFORCE_BUDGETS", undefined);
    vi.stubEnv("CASE_DAILY_ALLOWANCE_INR", undefined);
    vi.stubEnv("CASE_USER_DAILY_ALLOWANCE_INR", undefined);
    vi.stubEnv("CASE_RATE_SNAPSHOT", undefined);
    expect(getCaseProviders()).toMatchObject({ CASE_ENFORCE_BUDGETS: "false", rates: undefined });
    vi.stubEnv("CASE_DAILY_ALLOWANCE_INR", "not-a-number");
    vi.stubEnv("CASE_USER_DAILY_ALLOWANCE_INR", "-1");
    expect(getCaseProviders()).toMatchObject({ CASE_ENFORCE_BUDGETS: "false", rates: undefined });
    vi.stubEnv("CASE_RATE_SNAPSHOT", JSON.stringify({ ...rates, validUntil: "2000-01-01T00:00:00Z" }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(getCaseProviders().rates).toBeUndefined();
    warn.mockRestore();
    vi.stubEnv("CASE_ENFORCE_BUDGETS", "true");
    expect(() => getCaseProviders()).toThrow();
  });
  it("allows up to five automatic research calls, validates every call and retains actual billable-search usage", async () => {
    const fixture = webResponse();
    fixture.raw.output.unshift(...Array.from({ length: 4 }, () => structuredClone(fixture.call)));
    fixture.raw.tool_usage.web_search.num_requests = 5;
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(fixture.raw)); vi.stubGlobal("fetch", fetch);
    const result = await researchCaseWeb("anemia evaluation", fixtureCaseProviders, AbortSignal.timeout(1000), { ...webBudget, searchLimit: 5 });
    expect(result.usage.searches).toBe(5);
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toMatchObject({ max_tool_calls: 5, input: JSON.stringify({ query: "anemia evaluation" }) });
    fixture.raw.tool_usage.web_search.num_requests = 6;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const overrun = await researchCaseWeb("anemia evaluation", fixtureCaseProviders, AbortSignal.timeout(1000), { ...webBudget, searchLimit: 5 });
    warn.mockRestore();
    expect(overrun.usage.searches).toBe(6);
    expect(overrun.evidence[0].webSources?.length).toBeGreaterThan(0);
    fixture.raw.tool_usage.web_search.num_requests = 5;
    fixture.raw.output[0] = { ...fixture.call, action: { ...fixture.call.action, sources: [{ type: "url", url: "https://attacker.test/" }] } };
    const salvaged = await researchCaseWeb("anemia evaluation", fixtureCaseProviders, AbortSignal.timeout(1000), { ...webBudget, searchLimit: 5 });
    expect(salvaged.evidence[0].webSources).toEqual([{ title: "Synthetic NHS reference", url: "https://www.nhs.uk/conditions/iron-deficiency-anaemia/" }]);
    expect(JSON.stringify(salvaged)).not.toContain("attacker.test");
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("keeps trusted cited research when a multi-search response also opens pages, cites untrusted pages or is long", async () => {
    const fixture = webResponse();
    const opened = "https://www.who.int/news-room/fact-sheets/detail/anaemia";
    const text = `${"Iron deficiency is a common cause of microcytic anaemia. ".repeat(90)}End.`;
    const cite = (url: string, title: string) => ({ type: "url_citation", title, url, start_index: 0, end_index: 20 });
    const content = { type: "output_text", text, annotations: [
      ...Array.from({ length: 40 }, () => cite("https://www.nhs.uk/conditions/iron-deficiency-anaemia/", "Synthetic NHS reference")),
      cite(opened, "WHO anaemia"), cite("https://attacker.test/", "Untrusted"), cite("https://www.cdc.gov/not-opened/", "Not in results")
    ] };
    const reasoning = { type: "reasoning", summary: [] };
    fixture.raw.output = [
      ...Array.from({ length: 5 }, () => [reasoning, structuredClone(fixture.call)]).flat(),
      { type: "web_search_call", status: "completed", action: { type: "open_page", url: opened } },
      { type: "web_search_call", status: "completed", action: { type: "find_in_page", url: opened, pattern: "iron" } },
      { type: "message", content: [content] }
    ] as typeof fixture.raw.output;
    fixture.raw.tool_usage.web_search.num_requests = 5;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(fixture.raw)));
    const result = await researchCaseWeb("anemia evaluation", fixtureCaseProviders, AbortSignal.timeout(1000), { ...webBudget, searchLimit: 5 });
    expect(result.evidence[0].webSources?.map((source) => source.url)).toEqual([
      "https://www.nhs.uk/conditions/iron-deficiency-anaemia/", opened
    ]);
    expect(result.evidence[0].text.length).toBeLessThanOrEqual(4000);
    expect(result.usage.searches).toBe(5);
  });
  it("uses explicit UTF-16 offsets and rejects off-origin or malformed OCR operation references", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 202, headers: { "operation-location": operation } }));
    vi.stubGlobal("fetch", fetch);
    await submitCaseOcr(Buffer.from("fixture"), file, fixtureCaseProviders, AbortSignal.timeout(1000));
    expect(fetch.mock.calls[0][0]).toContain("stringIndexType=utf16CodeUnit");
    expect(() => checkedOcrUrl("https://attacker.test/documentintelligence/documentModels/prebuilt-read/analyzeResults/a", fixtureCaseProviders)).toThrow("invalid operation");
    expect(() => checkedOcrUrl(`${fixtureCaseProviders.CASE_OCR_ENDPOINT}/other`, fixtureCaseProviders)).toThrow();
  });
  it("rejects noncontiguous page numbers and word offsets instead of dropping invalid words", async () => {
    const raw = { status: "succeeded", analyzeResult: { content: "Hb 8.5", pages: [{ pageNumber: 2, spans: [{ offset: 0, length: 6 }], words: [] }] } };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(raw)));
    await expect(pollCaseOcr(operation, file, fixtureCaseProviders, AbortSignal.timeout(1000))).rejects.toThrow("every submitted page");
    raw.analyzeResult.pages[0].pageNumber = 1;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ...raw, analyzeResult: { ...raw.analyzeResult, pages: [{ pageNumber: 1, spans: [{ offset: 0, length: 6 }], words: [{ span: { offset: 10, length: 2 }, confidence: .9 }] }] } })));
    await expect(pollCaseOcr(operation, file, fixtureCaseProviders, AbortSignal.timeout(1000))).rejects.toThrow("word locations");
  });
  it("normalizes word geometry for browser masks without requiring coordinates for missing geometry", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      status: "succeeded", analyzeResult: { content: "Hb 8.5", pages: [{
        pageNumber: 1, width: 10, height: 20, spans: [{ offset: 0, length: 6 }],
        words: [
          { span: { offset: 0, length: 2 }, confidence: .9, polygon: [1, 2, 3, 2, 3, 4, 1, 4] },
          { span: { offset: 3, length: 3 }, confidence: .8 }
        ]
      }], styles: [{ isHandwritten: true, spans: [{ offset: 0, length: 6 }] }] }
    })));
    const pages = await pollCaseOcr(operation, file, fixtureCaseProviders, AbortSignal.timeout(1000));
    expect(pages![0].words[0].bounds).toEqual({ x: .1, y: .1, width: .2, height: .1 });
    expect(pages![0].words[1].bounds).toBeUndefined(); expect(pages![0].handwritten).toBe(true);
  });
  it("uses only the approved query in an isolated Responses search with trusted domains and retained receipts", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(webResponse().raw));
    vi.stubGlobal("fetch", fetch);
    const result = await researchCaseWeb("anemia evaluation", fixtureCaseProviders, AbortSignal.timeout(1000), webBudget);
    expect(fetch).toHaveBeenCalledTimes(1); expect(result.evidence).toHaveLength(1);
    expect(fetch.mock.calls[0][0]).toBe(`${fixtureCaseProviders.AZURE_OPENAI_ENDPOINT}/openai/v1/responses`);
    expect(fetch.mock.calls[0][1]?.redirect).toBe("error");
    const body = JSON.parse(String(fetch.mock.calls[0][1]?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: fixtureCaseProviders.CASE_REASONING_DEPLOYMENT, store: false, stream: false, truncation: "disabled",
      input: JSON.stringify({ query: "anemia evaluation" }), max_tool_calls: 1, tool_choice: "required",
      tools: [{ type: "web_search", search_context_size: "low", filters: { allowed_domains: [...caseMedicalSites] } }]
    });
    expect(body).not.toHaveProperty("previous_response_id"); expect(body).not.toHaveProperty("conversation");
    expect(JSON.stringify(body)).not.toContain("Hb 8.5");
    expect(result.usage).toEqual({ inputTokens: 200, outputTokens: 150, searches: 1 });
    expect(result.evidence[0]).toMatchObject({ contentKind: "search-summary", webSources: [{ title: "Synthetic NHS reference" }] });
    expect(checkedMedicalUrl("https://nhs.uk.attacker.test/")).toBeUndefined();
    expect(checkedMedicalUrl("https://user@nhs.uk/")).toBeUndefined();
    expect(checkedMedicalUrl("http://nhs.uk/")).toBeUndefined();
  });
  it("does not require a separate Web IQ key", () => {
    const { rates, ...settings } = fixtureCaseProviders;
    for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, String(value));
    vi.stubEnv("CASE_RATE_SNAPSHOT", JSON.stringify(rates)); vi.stubEnv("CASE_WEB_API_KEY", "");
    expect(getCaseProviders().CASE_REASONING_DEPLOYMENT).toBe("fixture-reasoner");
    expect(getCaseProviders()).not.toHaveProperty("CASE_WEB_API_KEY");
  });
  it("reserves report output and rejects insufficient context or output before submitting search", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect(() => caseWebPayload("anemia evaluation", fixtureCaseProviders, { ...webBudget, inputRemaining: 10 })).toThrow("No search was submitted");
    await expect(researchCaseWeb("anemia evaluation", fixtureCaseProviders, AbortSignal.timeout(1000), { ...webBudget, outputRemaining: 3000 })).rejects.toThrow("complete report");
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(["missing-search-usage", "missing-token-usage", "partial-token-usage", "over-context", "over-output", "incomplete", "off-domain", "invented-citation", "invalid-offset", "no-search", "extra-tool"] as const)(
    "fails visibly without retry and retains available receipts for %s", async (failure) => {
      const fixture = webResponse();
      let raw: unknown = fixture.raw;
      if (failure === "missing-search-usage") raw = { ...fixture.raw, tool_usage: undefined };
      if (failure === "missing-token-usage") raw = { ...fixture.raw, usage: undefined };
      if (failure === "partial-token-usage") raw = { ...fixture.raw, usage: { input_tokens: 200 } };
      if (failure === "over-context") fixture.raw.usage.input_tokens = 32000;
      if (failure === "over-output") fixture.raw.usage.output_tokens = 1800;
      if (failure === "incomplete") fixture.raw.status = "incomplete";
      if (failure === "off-domain") fixture.call.action.sources[0].url = "https://nhs.uk.attacker.test/";
      if (failure === "invented-citation") fixture.content.annotations[0].url = "https://www.nhs.uk/not-in-search/";
      if (failure === "invalid-offset") fixture.content.annotations[0].end_index = 9999;
      if (failure === "no-search") fixture.call.type = "reasoning";
      if (failure === "extra-tool") fixture.call.action.type = "open_page";
      const fetch = vi.fn(async () => Response.json(raw)); vi.stubGlobal("fetch", fetch);
      const error = await researchCaseWeb("anemia evaluation", fixtureCaseProviders, AbortSignal.timeout(1000), webBudget).catch((value: unknown) => value);
      expect(error).toMatchObject({ name: "CaseError", status: 502, usage: {
        ...(failure === "missing-token-usage" ? {} : { inputTokens: failure === "over-context" ? 32000 : 200 }),
        ...(["missing-token-usage", "partial-token-usage"].includes(failure) ? {} : { outputTokens: failure === "over-output" ? 1800 : 150 }),
        ...(failure === "missing-search-usage" ? {} : { searches: 1 })
      } });
      if (failure === "partial-token-usage") expect(error).not.toHaveProperty("usage.outputTokens");
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  it("accepts a zero-billable receipt without pretending the actual search-tool invocation did not happen", async () => {
    const fixture = webResponse(); fixture.raw.tool_usage.web_search.num_requests = 0;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(fixture.raw)));
    expect((await researchCaseWeb("anemia evaluation", fixtureCaseProviders, AbortSignal.timeout(1000), webBudget)).usage.searches).toBe(0);
  });
});
describe("dedicated economical reasoning", () => {
  it.each([{ ids: ["C1"] }, { ids: ["C2", "C9"] }])("restricts planning to the actual supplied reference IDs: $ids", ({ ids }) => {
    const supplied = { ...revision, spans: ids.map((id) => ({ ...revision.spans[0], id })) };
    const payload = caseModelPayload({ kind: "plan", revision: supplied, inputRemaining: 32000, outputRemaining: 8000 }, fixtureCaseProviders).params;
    const schema = payload.text.format.schema;
    const references = schema.properties?.factRefs;
    if (!references || typeof references !== "object") throw new Error("Missing planning reference schema.");
    const items = references.items;
    if (!items || typeof items !== "object" || Array.isArray(items)) throw new Error("Missing planning reference item schema.");
    const definitions = schema.definitions;
    const permitted: unknown = items.$ref?.startsWith("#/definitions/") && definitions && typeof definitions === "object"
      ? Reflect.get(definitions, items.$ref.slice("#/definitions/".length)) : items;
    expect(permitted).toMatchObject({ enum: ids });
    expect(JSON.stringify(payload.text.format.schema)).not.toMatch(/"allOf"|"uniqueItems"/u);
    expect(JSON.parse(payload.input).caseText.map((span: { id: string }) => span.id)).toEqual(ids);
  });
  it.each(["report", "answer"] as const)("emits provider-compatible %s definitions without unsupported schema intersections", (kind) => {
    const schema = caseModelPayload({ kind, revision, inputRemaining: 32000, outputRemaining: 8000 }, fixtureCaseProviders).params.text.format.schema;
    expect(JSON.stringify(schema)).not.toContain('"allOf"');
  });
  it("requests only a focused answer, citations and limitations for document questions", () => {
    const payload = caseModelPayload({ kind: "answer", revision, question: "Explain the reported value.", inputRemaining: 32000, outputRemaining: 8000 }, fixtureCaseProviders).params;
    expect(payload.text.format).toMatchObject({ name: "document_answer_v1", schema: { required: ["answer", "limitations"] } });
    expect(payload.instructions).toContain("Answer the user's specific question directly");
    expect(payload.text.format.schema).not.toHaveProperty("properties.differential");
    expect(payload).not.toHaveProperty("tools");
    expect(JSON.parse(payload.input)).toMatchObject({ question: "Explain the reported value." });
  });
  it("retains supported paragraphs and usage from one response without a second model call", async () => {
    const reasoning = { text: "More information would help clarify your question.", caseRefs: [], evidenceRefs: [] };
    const value = { ...fixtureDocumentAnswer, answer: [
      fixtureDocumentAnswer.answer[0],
      reasoning,
      { text: "Hb 15 g/dL is reported.", caseRefs: ["C1"], evidenceRefs: [] }
    ] };
    const fetch = vi.fn(async () => Response.json({
      id: "fixture-response", object: "response", created_at: 1, status: "completed",
      output: [{ type: "message", id: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(value), annotations: [] }] }],
      usage: { input_tokens: 123, output_tokens: 45, total_tokens: 168 }
    }));
    vi.stubGlobal("fetch", fetch);
    const result = await runCaseModel({ kind: "answer", revision, inputRemaining: 32000, outputRemaining: 8000 }, fixtureCaseProviders, AbortSignal.timeout(1000));
    expect(result).toMatchObject({ value: { answer: [fixtureDocumentAnswer.answer[0], reasoning] }, usage: { inputTokens: 123, outputTokens: 45 } });
    expect(result.warnings).toEqual([expect.stringContaining("statements were withheld")]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("preserves safe rejection counts and usage instead of replacing them with a generic unsupported-answer notice", async () => {
    const rejected = { ...fixtureDocumentAnswer, answer: [
      { text: "Private rejected response canary.", caseRefs: ["C99"], evidenceRefs: [] },
      { text: "Hb 15 g/dL is reported.", caseRefs: ["C1"], evidenceRefs: [] },
      { text: "The patient definitely has anemia.", caseRefs: ["C1"], evidenceRefs: [] }
    ] };
    const fetch = vi.fn(async () => Response.json({
      id: "fixture-response", object: "response", created_at: 1, status: "completed",
      output: [{ type: "message", id: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(rejected), annotations: [] }] }],
      usage: { input_tokens: 123, output_tokens: 45, total_tokens: 168 }
    }));
    vi.stubGlobal("fetch", fetch);
    let caught: unknown;
    try { await runCaseModel({ kind: "answer", revision, inputRemaining: 32000, outputRemaining: 8000 }, fixtureCaseProviders, AbortSignal.timeout(1000)); }
    catch (error) { caught = error; }
    expect(caught).toMatchObject({
      reason: "unsupported-answer", usage: { inputTokens: 123, outputTokens: 45 },
      message: expect.stringMatching(/1 had missing or unknown source references; 1 contained numerical content absent from their cited text; 1 failed clinical safety checks/u)
    });
    if (!(caught instanceof Error)) throw new Error("Expected an answer-validation failure.");
    expect(caught.message.length).toBeLessThanOrEqual(500);
    expect(caught.message).not.toMatch(/Private rejected response canary|C99/u);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("distinguishes a schema rejection before generation without exposing provider response details", async () => {
    const fetch = vi.fn(async () => Response.json({
      error: { type: "invalid_request_error", code: "invalid_json_schema", message: "Synthetic rejected schema.", param: "text.format.schema" }
    }, { status: 400 }));
    vi.stubGlobal("fetch", fetch);
    await expect(runCaseModel({ kind: "report", revision, inputRemaining: 32000, outputRemaining: 8000 }, fixtureCaseProviders, AbortSignal.timeout(1000)))
      .rejects.toMatchObject({ code: "model-schema-rejected" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("plans around the user's question and truthfully marks automatically extracted OCR as unreviewed", () => {
    const request = { kind: "plan" as const, revision: { ...revision, confirmed: false }, question: "Which missing findings would change this assessment?", inputRemaining: 32000, outputRemaining: 8000 };
    const payload = caseModelPayload(request, fixtureCaseProviders).params;
    expect(JSON.parse(payload.input)).toMatchObject({
      question: request.question, humanReviewed: false, caseText: revision.spans.map(({ id, text }) => ({ id, text }))
    });
    expect(payload).not.toHaveProperty("tools");
  });
  it("enforces the complete text bound without silently shortening the confirmed case", () => {
    expect(() => caseModelPayload({ kind: "plan", revision, inputRemaining: 10, outputRemaining: 8000 }, fixtureCaseProviders)).toThrow("nothing was silently truncated");
    const payload = caseModelPayload({ kind: "plan", revision, inputRemaining: 32000, outputRemaining: 8000 }, fixtureCaseProviders);
    expect(payload.params.store).toBe(false); expect(payload.params).not.toHaveProperty("tools");
    expect(payload.params.input).toContain("Hb 8.5 g/dL");
    const withoutSchema = Buffer.byteLength(payload.params.instructions) + Buffer.byteLength(payload.params.input) + 1024;
    expect(() => caseModelPayload({ kind: "plan", revision, inputRemaining: withoutSchema, outputRemaining: 8000 }, fixtureCaseProviders)).toThrow("context allowance");
  });
  it("preserves reported usage for invalid structured output without a paid retry", async () => {
    const fetch = vi.fn(async () => Response.json({
      id: "fixture-response", object: "response", created_at: 1, status: "completed",
      output: [{ type: "message", id: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify({ ...fixtureCasePlan, factRefs: ["C99"] }), annotations: [] }] }],
      usage: { input_tokens: 123, output_tokens: 45, total_tokens: 168 }
    }));
    vi.stubGlobal("fetch", fetch);
    const promise = runCaseModel({ kind: "plan", revision, inputRemaining: 32000, outputRemaining: 8000 }, fixtureCaseProviders, AbortSignal.timeout(1000));
    await expect(promise).rejects.toMatchObject({
      reason: "plan-unknown-refs", usage: { inputTokens: 123, outputTokens: 45 },
      message: expect.stringContaining("1 invalid case references")
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
