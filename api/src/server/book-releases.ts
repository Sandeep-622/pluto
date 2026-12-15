import { z } from "zod";
import { bookCatalog } from "./book-catalog";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
// The native-v1 supported selection; catalogue entries also include quarantined sources.
export const supplementBookIds = [
  "100-cases-clinical-medicine", "100-cases-surgery", "ali-dermatology-board-review", "bailey-love-surgery",
  "brs-gross-anatomy", "first-aid-qa-step1", "harrison-internal-medicine", "kanski-ophthalmology",
  "khanna-dermatology-std", "pathoma-pathology", "road-map-emergency-medicine", "robbins-cotran-pathology",
  "rosen-emergency-medicine", "short-course-psychiatry"
] as const;
export const bookReleaseRegistrySchema = z.object({
  schema_version: z.literal(1),
  books: z.record(z.string().regex(/^[a-z0-9][a-z0-9-]+$/), z.object({
    release_id: hash, source_sha256: hash, records_sha256: hash, review_sha256: hash,
    record_count: z.number().int().positive(),
    min_cosine_similarity: z.number().min(-1).max(1).optional()
  }).strict())
}).strict().superRefine((registry, context) => {
  const books = Object.entries(registry.books);
  if (!books.length || books.length > supplementBookIds.length) {
    context.addIssue({ code: "custom", path: ["books"], message: "Invalid active book count." });
  }
  const releases = new Set<string>();
  for (const [id, release] of books) {
    if (!supplementBookIds.some((bookId) => bookId === id) || !bookCatalog.some((book) => book.bookId === id) || releases.has(release.release_id)) {
      context.addIssue({ code: "custom", path: ["books", id], message: "Unknown book or ambiguous active release." });
    }
    releases.add(release.release_id);
  }
});
export type BookReleaseRegistry = z.infer<typeof bookReleaseRegistrySchema>;

export type BookRelease = {
  book_id: string; release_id: string; source_sha256: string; min_cosine_similarity?: number;
};
type ReleaseConfig = {
  BOOK_SUPPLEMENT_REGISTRY?: z.infer<typeof bookReleaseRegistrySchema>;
  BOOK_SUPPLEMENT_BOOK_ID?: string; BOOK_SUPPLEMENT_RELEASE?: string;
  BOOK_SUPPLEMENT_SOURCE_SHA256?: string; BOOK_VISUAL_MIN_COSINE_SIMILARITY?: number;
};

export function configuredBookReleases(config: ReleaseConfig): BookRelease[] {
  if (config.BOOK_SUPPLEMENT_REGISTRY) {
    return Object.entries(config.BOOK_SUPPLEMENT_REGISTRY.books).map(([book_id, release]) => ({ book_id, ...release }));
  }
  if (!config.BOOK_SUPPLEMENT_BOOK_ID || !config.BOOK_SUPPLEMENT_RELEASE || !config.BOOK_SUPPLEMENT_SOURCE_SHA256) {
    throw new Error("No active book supplement releases configured");
  }
  return [{
    book_id: config.BOOK_SUPPLEMENT_BOOK_ID, release_id: config.BOOK_SUPPLEMENT_RELEASE,
    source_sha256: config.BOOK_SUPPLEMENT_SOURCE_SHA256, min_cosine_similarity: config.BOOK_VISUAL_MIN_COSINE_SIMILARITY
  }];
}
