import type { Source } from "../../../../packages/shared/src/contract";
import { normalizeBookTitle, type BookScope } from "./book-catalog";

export type Chunk = {
  chunk_id: string; parent_id?: string; title: string; chunk: string;
  book_id?: string; specialties?: string[]; keywords?: string[]; population_scope?: BookScope; source_type?: string;
  physical_page?: number; source_sha256?: string;
};
export type Evidence = {
  id: string; title: string; text: string;
  bookId?: string; specialties?: string[]; keywords?: string[]; populationScope?: BookScope; sourceType?: string;
  physicalPage?: number; sourceSha256?: string;
};

export function isReadable(text: string): boolean {
  const visible = [...text].filter((character) => !/\s/u.test(character));
  if (visible.length < 60) return false;
  const damaged = visible.filter((character) => /[\p{Co}\uFFFD]/u.test(character)).length;
  return damaged / visible.length < 0.05 && /\p{L}{3}/u.test(text);
}

function shingles(text: string): Set<string> {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.slice(0, -4).map((_, index) => words.slice(index, index + 5).join(" ")));
}

function overlaps(left: Set<string>, right: Set<string>): boolean {
  if (Math.min(left.size, right.size) < 10) return false;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / Math.min(left.size, right.size) >= 0.9;
}

export function selectEvidence(chunks: Chunk[]): Evidence[] {
  const evidence: Evidence[] = [];
  const seen = new Set<string>();
  const selectedShingles: Set<string>[] = [];
  const bookCounts = new Map<string, number>();
  const candidates = chunks.flatMap((chunk, rank) => {
    const text = chunk.chunk.trim().slice(0, 4000);
    const normalized = text.replace(/\s+/gu, " ");
    if (!chunk.title.trim() || !isReadable(text)) return [];
    return [{ chunk, text, normalized, rank, key: chunk.book_id ?? normalizeBookTitle(chunk.title), shingles: shingles(text) }];
  });
  let remaining = 32000;
  while (candidates.length && evidence.length < 8 && remaining >= 200) {
    const priority = (candidate: typeof candidates[number]) => candidate.rank
      + (bookCounts.get(candidate.key) ?? 0) * 8;
    candidates.sort((left, right) => priority(left) - priority(right));
    const candidate = candidates.shift()!;
    const { chunk, text, key } = candidate;
    if ((bookCounts.get(key) ?? 0) >= 3 || seen.has(candidate.normalized) || selectedShingles.some((other) => overlaps(other, candidate.shingles))) continue;
    const excerpt = text.slice(0, remaining);
    evidence.push({
      id: `B${evidence.length + 1}`, title: chunk.title, text: excerpt,
      bookId: chunk.book_id, specialties: chunk.specialties, keywords: chunk.keywords,
      populationScope: chunk.population_scope ?? "unknown", sourceType: chunk.source_type,
      ...(chunk.physical_page ? { physicalPage: chunk.physical_page, sourceSha256: chunk.source_sha256 } : {})
    });
    selectedShingles.push(candidate.shingles);
    seen.add(candidate.normalized);
    bookCounts.set(key, (bookCounts.get(key) ?? 0) + 1);
    remaining -= excerpt.length;
  }
  return evidence;
}

export function citedBookSources(text: string, evidence: Evidence[]): Source[] {
  const ids = new Set([...text.matchAll(/\[(B\d+)\]/g)].map((match) => match[1]));
  return evidence.filter((source) => ids.has(source.id))
    .map(({ id, title, text: passage, physicalPage, sourceSha256 }) => ({
      kind: "books", id, title, excerpt: passage.length > 600 ? `${passage.slice(0, 597)}...` : passage,
      ...(physicalPage ? { physicalPage, sourceSha256 } : {})
    }));
}

export function hasUnknownBookCitations(text: string, evidence: Evidence[]): boolean {
  const known = new Set(evidence.map((source) => source.id));
  return [...text.matchAll(/\[(B\d+)\]/g)].some((match) => !known.has(match[1]));
}
