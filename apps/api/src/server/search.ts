import { z } from "zod";
import { getConfig } from "./config";
import { selectEvidence, type Evidence } from "./evidence";
import { retrieveSupplements, type VisualCandidate } from "./book-supplements";
import { metadataFields, metadataVersion } from "./book-catalog";
import { planQuery, type QueryPlan, type TokenUsage } from "./query-planner";
import type { ChatRequest } from "../../../../packages/shared/src/contract";

const resultSchema = z.object({ value: z.array(z.object({
  chunk_id: z.string(), parent_id: z.string().optional(), title: z.string(), chunk: z.string(),
  book_id: z.string().min(1), specialties: z.array(z.string()).min(1), keywords: z.array(z.string()).min(1),
  population_scope: z.enum(["mixed", "adult-focused", "adult-only", "pediatric", "obstetric", "unknown"]),
  source_type: z.enum(["textbook", "review", "casebook", "unknown"]),
  metadata_version: z.literal(metadataVersion), metadata_status: z.literal("reviewed")
})) });

export function searchRequest(request: ChatRequest, plan: QueryPlan) {
  const config = getConfig();
  const filters = [`metadata_version eq '${metadataVersion}'`, "metadata_status eq 'reviewed'"];
  if (plan.population === "adult") filters.push("population_scope ne 'pediatric'");
  if (plan.population === "pediatric") filters.push("population_scope ne 'adult-only'");
  if (plan.bookRestriction === "only") filters.push(`search.in(book_id, '${plan.bookIds.join(",")}', ',')`);
  const populationTags = plan.population === "pediatric" ? ["pediatric", "mixed"]
    : plan.population === "mixed" ? ["mixed", "pediatric", "adult-focused", "adult-only"]
      : ["mixed", "adult-focused", ...(plan.population === "adult" ? ["adult-only"] : [])];
  const parameter = (name: string, values: readonly string[]) => `${name}:${values.join(",") || "__no_preference__"}`;
  const query = `${request.question}\n${plan.searchQuery}`;
  return {
    search: query, searchFields: "chunk,title,keywords,specialties", queryType: "simple",
    vectorQueries: [{ kind: "text", text: `${plan.standaloneQuestion}\n${plan.searchQuery}`, fields: "text_vector", k: 50 }],
    select: `chunk_id,parent_id,title,chunk,${metadataFields.join(",")}`, top: 50,
    filter: filters.join(" and "), vectorFilterMode: "preFilter",
    scoringProfile: "medical-metadata",
    scoringParameters: [parameter("specialtyTags", plan.specialties), parameter("keywordTags", plan.keywords), parameter("populationTags", populationTags), parameter("bookTags", plan.bookIds), parameter("sourceTypeTags", plan.sourceTypes)],
    ...(config.AZURE_SEARCH_SEMANTIC_CONFIGURATION ? { queryType: "semantic", semanticConfiguration: config.AZURE_SEARCH_SEMANTIC_CONFIGURATION } : {})
  };
}

async function sleepWithSignal(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw signal.reason ?? new Error("Aborted");
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { signal.removeEventListener("abort", onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(signal.reason ?? new Error("Aborted")); };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function searchNativeChunks(
  payload: unknown,
  signal: AbortSignal,
  config: Pick<ReturnType<typeof getConfig>, "AZURE_SEARCH_ENDPOINT" | "AZURE_SEARCH_INDEX" | "AZURE_SEARCH_API_VERSION" | "AZURE_SEARCH_API_KEY"> = getConfig(),
  maxAttempts = 3
) {
  const url = `${config.AZURE_SEARCH_ENDPOINT.replace(/\/$/, "")}/indexes/${encodeURIComponent(config.AZURE_SEARCH_INDEX)}/docs/search?api-version=${encodeURIComponent(config.AZURE_SEARCH_API_VERSION)}`;
  let response: Response | undefined;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    response = await fetch(url, {
      method: "POST", headers: { "api-key": config.AZURE_SEARCH_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]), cache: "no-store"
    });
    if (response.ok || response.status !== 429 || attempt === maxAttempts - 1) break;
    await sleepWithSignal(400 * (attempt + 1), signal);
  }
  if (!response?.ok) {
    console.error("Search request failed", { status: response?.status });
    throw new Error(response?.status === 429 ? "Book search is busy. Please try again shortly." : "Book search is unavailable. Please try again or contact the demo administrator.");
  }
  return resultSchema.parse(await response.json()).value;
}

export async function retrieveBooks(request: ChatRequest, signal: AbortSignal, onUsage?: (usage: TokenUsage) => void): Promise<{
  plan: QueryPlan; evidence: Evidence[]; bookVisuals?: VisualCandidate[]; supplementNotice?: string;
}> {
  const plan = await planQuery(request, signal, onUsage);
  if (plan.needsClarification) return { plan, evidence: [], bookVisuals: [], supplementNotice: undefined };
  const native = await searchNativeChunks(searchRequest(request, plan), signal);
  const supplements = await retrieveSupplements(plan, searchRequest(request, plan).filter, signal, onUsage);
  const candidates = native.flatMap((chunk, index) => [chunk, ...(supplements.chunks[index] ? [supplements.chunks[index]] : [])]);
  candidates.push(...supplements.chunks.slice(native.length));
  return { plan, evidence: selectEvidence(candidates), bookVisuals: supplements.visuals, supplementNotice: supplements.notice };
}
