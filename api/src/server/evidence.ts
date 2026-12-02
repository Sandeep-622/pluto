import type { Source } from "../../../src/lib/contract";
import { bookMetadata, normalizeBookTitle, type BookScope } from "./book-catalog";
import { patientPopulation, type PatientPopulation } from "./conversation";

export type Chunk = { chunk_id: string; parent_id?: string; title: string; chunk: string };
export type Evidence = {
  id: string; title: string; text: string;
  bookId?: string; specialties?: string[]; populationScope?: BookScope; passagePopulation?: PatientPopulation;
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

function scopePenalty(scope: BookScope, passage: PatientPopulation, population: PatientPopulation): number {
  if (population === "mixed") return 0;
  if (population === "adult" && (scope === "pediatric" || passage === "pediatric")) return 30;
  if (population === "pediatric" && (scope === "adult-focused" || passage === "adult")) return 12;
  if (population === "unspecified" && (scope === "pediatric" || passage === "pediatric")) return 10;
  return 0;
}

export function selectEvidence(chunks: Chunk[], population: PatientPopulation = "unspecified"): Evidence[] {
  const evidence: Evidence[] = [];
  const seen = new Set<string>();
  const selectedShingles: Set<string>[] = [];
  const bookCounts = new Map<string, number>();
  const candidates = chunks.flatMap((chunk, rank) => {
    const text = chunk.chunk.trim().slice(0, 4000);
    const normalized = text.replace(/\s+/gu, " ");
    if (!chunk.title.trim() || !isReadable(text)) return [];
    const book = bookMetadata(chunk.title);
    const passagePopulation = patientPopulation(text);
    return [{ chunk, text, normalized, book, passagePopulation, rank, key: book?.bookId ?? normalizeBookTitle(chunk.title), shingles: shingles(text) }];
  });
  let remaining = 32000;
  while (candidates.length && evidence.length < 8 && remaining >= 200) {
    const priority = (candidate: typeof candidates[number]) => candidate.rank
      + scopePenalty(candidate.book?.populationScope ?? "unknown", candidate.passagePopulation, population)
      + (bookCounts.get(candidate.key) ?? 0) * 8;
    candidates.sort((left, right) => priority(left) - priority(right));
    const candidate = candidates.shift()!;
    const { chunk, text, book, passagePopulation, key } = candidate;
    if ((bookCounts.get(key) ?? 0) >= 3 || seen.has(candidate.normalized) || selectedShingles.some((other) => overlaps(other, candidate.shingles))) continue;
    const excerpt = text.slice(0, remaining);
    evidence.push({
      id: `B${evidence.length + 1}`, title: chunk.title, text: excerpt,
      bookId: book?.bookId, specialties: book?.specialties,
      populationScope: book?.populationScope ?? "unknown", passagePopulation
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
    .map(({ id, title }) => ({ kind: "books", id, title }));
}

export function hasUnknownBookCitations(text: string, evidence: Evidence[]): boolean {
  const known = new Set(evidence.map((source) => source.id));
  return [...text.matchAll(/\[(B\d+)\]/g)].some((match) => !known.has(match[1]));
}
