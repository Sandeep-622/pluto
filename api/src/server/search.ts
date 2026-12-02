import { z } from "zod";
import { getConfig } from "./config";
import { selectEvidence } from "./evidence";
import { bookCatalog, bookMetadata } from "./book-catalog";
import { conversationContext } from "./conversation";
import type { ChatRequest } from "../../../src/lib/contract";

const resultSchema = z.object({ value: z.array(z.object({
  chunk_id: z.string(), parent_id: z.string().optional(), title: z.string(), chunk: z.string()
})) });

export async function retrieveBooks(request: ChatRequest, signal: AbortSignal) {
  const config = getConfig();
  const { retrievalQuery: query, population } = conversationContext(request);
  const url = `${config.AZURE_SEARCH_ENDPOINT.replace(/\/$/, "")}/indexes/${encodeURIComponent(config.AZURE_SEARCH_INDEX)}/docs/search?api-version=${encodeURIComponent(config.AZURE_SEARCH_API_VERSION)}`;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(45000)]);
  const search = async (filter?: string) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "api-key": config.AZURE_SEARCH_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        search: query,
        searchFields: "chunk,title",
        vectorQueries: [{ kind: "text", text: query, fields: "text_vector", k: 50 }],
        select: "chunk_id,parent_id,title,chunk",
        top: filter ? 30 : 50,
        ...(filter ? { filter, vectorFilterMode: "preFilter" } : {}),
        ...(config.AZURE_SEARCH_SEMANTIC_CONFIGURATION ? {
          queryType: "semantic", semanticConfiguration: config.AZURE_SEARCH_SEMANTIC_CONFIGURATION
        } : {})
      }),
      signal: deadline,
      cache: "no-store"
    });
    if (!response.ok) {
      console.error("Search request failed", { status: response.status });
      throw new Error(response.status === 429
        ? "Book search is busy. Please try again shortly."
        : "Book search is unavailable. Please try again or contact the demo administrator.");
    }
    return resultSchema.parse(await response.json()).value;
  };
  const primary = await search();
  const pediatricCount = primary.slice(0, 10).filter((chunk) => bookMetadata(chunk.title)?.populationScope === "pediatric").length;
  const needsPediatric = population === "pediatric" && primary.length > 0 && pediatricCount === 0;
  const needsGeneral = (population === "adult" || population === "unspecified") && pediatricCount >= 5;
  if (!needsPediatric && !needsGeneral) return selectEvidence(primary, population);

  // search.ismatch works on the existing searchable title field; no live schema change is required.
  const pediatricTitles = bookCatalog.filter((book) => book.populationScope === "pediatric")
    .map((book) => `search.ismatch('"${book.filename.replace(/["\\]/g, "\\$&").replace(/'/g, "''")}"', 'title', 'simple', 'all')`).join(" or ");
  const supplemental = await search(needsPediatric ? `(${pediatricTitles})` : `not (${pediatricTitles})`);
  const candidates = new Map<string, { chunk: typeof primary[number]; score: number }>();
  for (const results of [primary, supplemental]) {
    results.forEach((chunk, rank) => {
      const previous = candidates.get(chunk.chunk_id);
      candidates.set(chunk.chunk_id, { chunk, score: (previous?.score ?? 0) + 1 / (60 + rank + 1) });
    });
  }
  return selectEvidence([...candidates.values()].sort((left, right) => right.score - left.score).map(({ chunk }) => chunk), population);
}
