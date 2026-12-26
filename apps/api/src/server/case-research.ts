import { z } from "zod";
import type { ResponseCreateParamsNonStreaming } from "openai/resources/responses/responses";
import { caseLimits, caseModelOutputLimits, documentChatLimits, type CaseEvidence, type CasePlan } from "../../../../packages/shared/src/cases-contract";
import { metadataFields, metadataVersion } from "./book-catalog";
import { selectEvidence } from "./evidence";
import { searchNativeChunks } from "./search";
import { boundedProviderJson } from "./case-ocr";
import { CaseError, requireCase, validateResearchQuery } from "./case-domain";
import type { CaseProviders } from "./case-config";
import { caseWebInstructions } from "../skills/case-analysis";

export const caseMedicalSites = ["who.int", "nice.org.uk", "cdc.gov", "nhs.uk", "icmr.gov.in", "pubmed.ncbi.nlm.nih.gov"] as const;
export function checkedMedicalUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password
      || !caseMedicalSites.some((site) => url.hostname === site || url.hostname.endsWith(`.${site}`))) return undefined;
    return url.href;
  } catch { return undefined; }
}
export type CaseWebBudget = { inputRemaining: number; outputRemaining: number; searchLimit?: number };
export type CaseWebReceipt = { inputTokens?: number; outputTokens?: number; searches?: number };
export type CaseWebResult = {
  evidence: CaseEvidence[];
  usage: { inputTokens: number; outputTokens: number; searches: number };
};
export class CaseWebFailure extends CaseError {
  constructor(code: string, message: string, readonly usage: CaseWebReceipt) {
    super(502, code, message);
  }
}
const inputUsageSchema = z.object({ usage: z.object({ input_tokens: z.number().int().positive() }) });
const outputUsageSchema = z.object({ usage: z.object({ output_tokens: z.number().int().nonnegative() }) });
const searchUsageSchema = z.object({ tool_usage: z.object({
  web_search: z.object({ num_requests: z.number().int().nonnegative() })
}) });
const searchCallSchema = z.object({
  status: z.literal("completed"),
  action: z.discriminatedUnion("type", [
    z.object({ type: z.literal("search"), sources: z.array(z.object({ url: z.string().max(2048) }).passthrough()).max(100).optional() }).passthrough(),
    z.object({ type: z.literal("open_page"), url: z.string().max(2048).nullish() }).passthrough(),
    z.object({ type: z.literal("find_in_page"), url: z.string().max(2048).nullish() }).passthrough()
  ])
});
const searchTextSchema = z.object({
  text: z.string().min(1).max(20_000),
  annotations: z.array(z.object({ type: z.string() }).passthrough()).max(200)
});
const urlCitationSchema = z.object({
  type: z.literal("url_citation"), title: z.string().max(500).optional(),
  url: z.string().max(2048), start_index: z.number().int().nonnegative(), end_index: z.number().int().positive()
});
const webTextLimit = 4000;
const webSourceLimit = 8;
export function caseWebPayload(query: string, config: CaseProviders, budget: CaseWebBudget) {
  const searchLimit = budget.searchLimit ?? caseLimits.searches;
  requireCase(Number.isInteger(searchLimit) && searchLimit >= 1 && searchLimit <= documentChatLimits.searches,
    422, "search-budget", "Invalid medical research search allowance.");
  const params = {
    model: config.CASE_REASONING_DEPLOYMENT, store: false, stream: false,
    reasoning: { effort: "low" }, truncation: "disabled",
    instructions: caseWebInstructions, input: JSON.stringify({ query: validateResearchQuery(query) }),
    tools: [{ type: "web_search", search_context_size: "low", filters: { allowed_domains: [...caseMedicalSites] } }],
    tool_choice: "required", max_tool_calls: searchLimit,
    include: ["web_search_call.action.sources"],
    max_output_tokens: Math.min(caseModelOutputLimits.web, budget.outputRemaining - 2400)
  } satisfies ResponseCreateParamsNonStreaming;
  const inputBound = Buffer.byteLength(JSON.stringify(params)) + 1024;
  requireCase(inputBound <= budget.inputRemaining, 422, "context-budget", "The approved query does not fit the remaining model-input allowance. No search was submitted.");
  requireCase(params.max_output_tokens >= 800, 422, "output-budget", "Not enough output allowance remains for isolated web research and a complete report.");
  return { params, inputBound };
}
export async function researchCaseWeb(query: string, config: CaseProviders, signal: AbortSignal, budget: CaseWebBudget): Promise<CaseWebResult> {
  const { params } = caseWebPayload(query, config, budget);
  const response = await fetch(`${config.AZURE_OPENAI_ENDPOINT.replace(/\/$/u, "")}/openai/v1/responses`, {
    method: "POST", redirect: "error", signal,
    headers: { "api-key": config.AZURE_OPENAI_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(params)
  });
  const usage: CaseWebReceipt = {};
  try {
    const raw = await boundedProviderJson(response, 100_000);
    const input = inputUsageSchema.safeParse(raw), output = outputUsageSchema.safeParse(raw), searches = searchUsageSchema.safeParse(raw);
    if (input.success) usage.inputTokens = input.data.usage.input_tokens;
    if (output.success) usage.outputTokens = output.data.usage.output_tokens;
    if (searches.success) usage.searches = searches.data.tool_usage.web_search.num_requests;
    requireCase(response.ok, 502, "web-failed", "Trusted web research was unavailable. Reconcile this attempted operation; no automatic retry was made.");
    requireCase(input.success && output.success && searches.success, 502, "web-usage", "Web research had no complete token/search usage receipt. Reconcile the attempt before a paid rerun; no report was generated.");
    // Searches the provider already ran are billed either way, so use their results and record the actual count.
    if (searches.data.tool_usage.web_search.num_requests > params.max_tool_calls) console.warn("Case web research exceeded its requested search count", {
      requested: params.max_tool_calls, reported: searches.data.tool_usage.web_search.num_requests
    });
    requireCase(input.data.usage.input_tokens <= budget.inputRemaining && output.data.usage.output_tokens <= params.max_output_tokens,
      502, "web-token-budget", "Web research exceeded the remaining token allowance. Usage was retained and report generation was stopped.");
    const result = z.object({
      status: z.literal("completed"), output: z.array(z.object({ type: z.string() }).passthrough()).max(60)
    }).parse(raw);
    const calls = result.output.filter((item) => item.type === "web_search_call").map((item) => searchCallSchema.parse(item).action);
    requireCase(calls.some((action) => action.type === "search"), 502, "web-search-count", "Web research did not return a completed search.");
    const known = new Set<string>();
    for (const action of calls) {
      const urls = action.type === "search" ? (action.sources ?? []).map((source) => source.url) : action.url ? [action.url] : [];
      for (const value of urls) { const url = checkedMedicalUrl(value); if (url) known.add(url); }
    }
    const webSources = new Map<string, { title: string; url: string }>();
    const parts: string[] = [];
    for (const item of result.output) {
      requireCase(["reasoning", "message", "web_search_call"].includes(item.type), 502, "web-output", "Web research returned an unexpected tool or output.");
      if (item.type !== "message") continue;
      const message = z.object({ content: z.array(z.object({ type: z.string() }).passthrough()).max(8) }).parse(item);
      for (const content of message.content) {
        if (content.type !== "output_text") continue;
        const text = searchTextSchema.parse(content);
        for (const annotation of text.annotations) {
          const citation = urlCitationSchema.safeParse(annotation);
          if (!citation.success) continue;
          const url = checkedMedicalUrl(citation.data.url);
          if (!url || !known.has(url) || citation.data.start_index >= citation.data.end_index || citation.data.end_index > text.text.length) continue;
          if (!webSources.has(url) && webSources.size < webSourceLimit) webSources.set(url, { title: citation.data.title?.trim() || new URL(url).hostname, url });
        }
        parts.push(text.text);
      }
    }
    let text = parts.join("\n\n").trim();
    if (text.length > webTextLimit) text = `${text.slice(0, webTextLimit - 1).trimEnd()}…`;
    requireCase(text.length > 0 && webSources.size > 0,
      502, "web-no-evidence", "Web research returned no usable cited summary from the approved medical sites.");
    return {
      evidence: [{ id: "W1", kind: "web", title: "Trusted-site web-search summary", text, contentKind: "search-summary", webSources: [...webSources.values()] }],
      usage: { inputTokens: input.data.usage.input_tokens, outputTokens: output.data.usage.output_tokens, searches: searches.data.tool_usage.web_search.num_requests }
    };
  } catch (error) {
    throw new CaseWebFailure(error instanceof CaseError ? error.code : "web-invalid",
      error instanceof CaseError ? error.message : "Web research returned incomplete or invalid source data. Available usage was retained; no automatic retry was made.", usage);
  }
}

export async function researchCaseBooks(plan: CasePlan, config: CaseProviders, signal: AbortSignal): Promise<CaseEvidence[]> {
  const groups = await Promise.all(plan.bookQueries.map((query) => searchNativeChunks({
    search: validateResearchQuery(query), searchFields: "chunk,title,keywords,specialties",
    queryType: "simple", top: 20,
    vectorQueries: [{ kind: "text", text: query, fields: "text_vector", k: 30 }],
    select: `chunk_id,parent_id,title,chunk,${metadataFields.join(",")}`,
    filter: `metadata_version eq '${metadataVersion}' and metadata_status eq 'reviewed'`,
    vectorFilterMode: "preFilter"
  }, signal, config, 1)));
  const selected = selectEvidence(groups.flat());
  requireCase(selected.length > 0, 422, "books-no-evidence", "No readable supporting book passages were found. This is not evidence that the books lack an answer.");
  return selected.slice(0, 5).map((source, i) => ({
    id: `B${i + 1}`, kind: "book", title: source.title, text: source.text.slice(0, 2200),
    bookId: source.bookId, populationScope: source.populationScope,
    ...(source.sourceSha256 ? { sourceSha256: source.sourceSha256 } : {}),
    ...(source.physicalPage ? { physicalPage: source.physicalPage } : {})
  }));
}

export function assertCaseResearchBudget(searches: number) {
  requireCase(searches < caseLimits.searches, 409, "search-budget", "This analysis has already used its single web-research attempt.");
}
