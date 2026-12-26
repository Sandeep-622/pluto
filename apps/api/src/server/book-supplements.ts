import { z } from "zod";
import { bookCatalog, metadataVersion } from "./book-catalog";
import { getConfig } from "./config";
import type { Chunk } from "./evidence";
import type { QueryPlan, TokenUsage } from "./query-planner";
import type { BookVisual } from "../../../../packages/shared/src/contract";
import { configuredBookReleases, type BookRelease } from "./book-releases";
import { captionRelevanceMethod, judgeVisualRelevance, visualCosineSimilarity } from "./book-visual-relevance";
export { visualCosineSimilarity } from "./book-visual-relevance";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const supplementSchema = z.object({
  id: hash, release_id: hash, source_sha256: hash, book_id: z.string(),
  title: z.string().min(1).max(300), edition: z.string().min(1).max(100),
  physical_page: z.number().int().positive(),
  record_type: z.enum(["visual", "ocr_passage"]),
  review_status: z.enum(["retrieval-approved", "evidence-approved"]),
  allowed_audience: z.literal("all_authenticated"),
  metadata_version: z.literal(metadataVersion), metadata_status: z.literal("reviewed"),
  population_scope: z.enum(["mixed", "adult-focused", "adult-only", "pediatric", "obstetric", "unknown"]),
  specialties: z.array(z.string()).min(1), keywords: z.array(z.string()).min(1),
  source_type: z.enum(["textbook", "review", "casebook", "unknown"]),
  chunk: z.string().max(4000).nullish(),
  kind: z.enum(["figure", "table", "flowchart", "diagram", "clinical-photo"]).nullish(),
  caption: z.string().min(1).max(1000).nullish(),
  retrieval_text: z.string().min(1).max(10000).optional(),
  thumbnail_sha256: hash.nullish(), display_sha256: hash.nullish(),
  thumbnail_bytes: z.number().int().positive().max(8388608).nullish(),
  display_bytes: z.number().int().positive().max(8388608).nullish(),
  "@search.score": z.number().nonnegative().optional(),
  "@search.documentDebugInfo": z.unknown().optional()
});
export type Supplement = z.infer<typeof supplementSchema>;
export type VisualCandidate = Omit<BookVisual, "sourceId">;
export type Supplements = { chunks: Chunk[]; visuals: VisualCandidate[]; notice?: string };

export function supplementSearchBody(text: string, vector: number[], filter: string, recordType: "visual" | "ocr_passage") {
  return {
    search: text, searchFields: "retrieval_text,title,keywords,specialties",
    vectorQueries: [{ kind: "vector", vector, fields: "text_vector", k: 12 }],
    top: 12, vectorFilterMode: "preFilter", filter,
    ...(recordType === "visual" ? { debug: "vector" } : {})
  };
}

export function selectRelevantVisuals<T extends Pick<Supplement, "@search.documentDebugInfo">>(records: T[], minimumCosine: number | ((record: T) => number)): T[] {
  if (typeof minimumCosine === "number") z.number().min(-1).max(1).parse(minimumCosine);
  return records.filter((record) => {
    const minimum = z.number().min(-1).max(1).parse(typeof minimumCosine === "function" ? minimumCosine(record) : minimumCosine);
    const similarity = visualCosineSimilarity(record);
    return similarity !== null && similarity >= minimum;
  }).slice(0, 3);
}

export function activeSupplement(record: Supplement): boolean {
  const config = getConfig();
  const book = bookCatalog.find((book) => book.bookId === record.book_id);
  const release = configuredBookReleases(config).find((release) => release.book_id === record.book_id);
  return record.release_id === release?.release_id
    && record.source_sha256 === release?.source_sha256 && !!book
    && record.population_scope === book.populationScope && record.source_type === book.sourceType
    && record.specialties.join("|") === book.specialties.join("|")
    && record.keywords.join("|") === book.keywords.join("|");
}

export function supplementFilter(releases: BookRelease[] = configuredBookReleases(getConfig())) {
  if (!releases.length) throw new Error("No eligible book releases");
  return `(${releases.map((release) => `(release_id eq '${release.release_id}' and source_sha256 eq '${release.source_sha256}' and book_id eq '${release.book_id}')`).join(" or ")}) and allowed_audience eq 'all_authenticated'`;
}

export async function searchSupplements(body: object, signal: AbortSignal): Promise<Supplement[]> {
  const config = getConfig();
  const url = `${config.AZURE_SEARCH_ENDPOINT.replace(/\/$/, "")}/indexes/${encodeURIComponent(config.BOOK_SUPPLEMENT_INDEX!)}/docs/search?api-version=${encodeURIComponent(config.AZURE_SEARCH_API_VERSION)}`;
  const response = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json", "api-key": config.AZURE_SEARCH_API_KEY },
    body: JSON.stringify(body), signal, cache: "no-store"
  });
  if (!response.ok) throw new Error("Supplement search is unavailable");
  const records = z.object({ value: z.array(supplementSchema).max(12) }).parse(await response.json()).value;
  if (records.some((record) => !activeSupplement(record))) throw new Error("Supplement release or canonical metadata mismatch");
  return records;
}

export async function retrieveSupplements(plan: QueryPlan, eligibility: string, signal: AbortSignal, onUsage?: (usage: TokenUsage) => void): Promise<Supplements> {
  const config = getConfig();
  const visualsEnabled = config.ENABLE_BOOK_VISUALS === "true";
  const proseEnabled = config.ENABLE_BOOK_OCR_EVIDENCE === "true";
  if (!visualsEnabled && !proseEnabled) return { chunks: [], visuals: [] };
  const releases = configuredBookReleases(config).filter((release) => plan.bookRestriction !== "only" || plan.bookIds.includes(release.book_id));
  if (!releases.length) return { chunks: [], visuals: [] };
  const boundedSignal = AbortSignal.any([signal, AbortSignal.timeout(20000)]);
  try {
    const response = await fetch(`${config.AZURE_OPENAI_ENDPOINT.replace(/\/$/, "")}/openai/deployments/${encodeURIComponent(config.AZURE_OPENAI_EMBEDDING_DEPLOYMENT!)}/embeddings?api-version=2024-02-01`, {
      method: "POST", headers: { "Content-Type": "application/json", "api-key": config.AZURE_OPENAI_API_KEY },
      body: JSON.stringify({ input: `${plan.standaloneQuestion}\n${plan.searchQuery}`, dimensions: 1536 }),
      signal: boundedSignal, cache: "no-store"
    });
    if (!response.ok) throw new Error("Supplement query embedding unavailable");
    const embedding = z.object({
      model: z.literal("text-embedding-3-small"),
      data: z.array(z.object({ embedding: z.array(z.number()).length(1536) })).length(1),
      usage: z.object({ prompt_tokens: z.number().int().nonnegative() })
    }).parse(await response.json());
    onUsage?.({ inputTokens: embedding.usage.prompt_tokens, outputTokens: 0 });
    const search = (recordType: "visual" | "ocr_passage", status: string) => searchSupplements(supplementSearchBody(
      `${plan.standaloneQuestion}\n${plan.searchQuery}`, embedding.data[0].embedding,
      `${eligibility} and ${supplementFilter(releases)} and record_type eq '${recordType}' and review_status eq '${status}'`, recordType
    ), boundedSignal).then((records) => {
      if (records.some((r) => r.record_type !== recordType || r.review_status !== status
        || !releases.some((release) => release.book_id === r.book_id)
        || (plan.population === "adult" && r.population_scope === "pediatric")
        || (plan.population === "pediatric" && r.population_scope === "adult-only"))) throw new Error("Supplement eligibility mismatch");
      if (records.some((r) => recordType === "visual" ? !r.kind || !r.caption || !r.thumbnail_sha256 || !r.display_sha256 : !r.chunk)) {
        throw new Error("Approved supplement is incomplete");
      }
      if (recordType !== "visual") return records;
      return config.BOOK_VISUAL_RELEVANCE_METHOD === captionRelevanceMethod
        ? judgeVisualRelevance(plan.standaloneQuestion, records, config, boundedSignal, onUsage)
        : selectRelevantVisuals(records, (record) => releases.find((release) => release.book_id === record.book_id)!.min_cosine_similarity!);
    });
    const [visualResult, proseResult] = await Promise.allSettled([
      visualsEnabled ? search("visual", "retrieval-approved") : Promise.resolve([]),
      proseEnabled ? search("ocr_passage", "evidence-approved") : Promise.resolve([])
    ]);
    const failed = visualResult.status === "rejected" || proseResult.status === "rejected";
    if (failed) console.error("Supplement retrieval partially unavailable");
    return {
      chunks: proseResult.status === "fulfilled" ? proseResult.value.map((r) => {
        if (!r.chunk) throw new Error("Approved prose is missing");
        return { ...r, chunk_id: r.id, chunk: r.chunk };
      }) : [],
      visuals: visualResult.status === "fulfilled" ? visualResult.value
        .map((r) => {
          if (!r.kind || !r.caption || !r.thumbnail_sha256 || !r.display_sha256) throw new Error("Approved visual is incomplete");
          return { assetId: r.id, releaseId: r.release_id, sourceSha256: r.source_sha256, bookId: r.book_id,
            title: r.title, edition: r.edition, physicalPage: r.physical_page, kind: r.kind, caption: r.caption };
        }) : [],
      ...(failed ? { notice: "Some reviewed book supplements are unavailable. The answer uses only the evidence actually retrieved." } : {})
    };
  } catch (error) {
    signal.throwIfAborted();
    console.error("Supplement retrieval failed", { type: error instanceof Error ? error.name : "unknown" });
    return { chunks: [], visuals: [], notice: "Reviewed book supplements are unavailable. No unreviewed OCR or visual labels were used as answer evidence." };
  }
}
