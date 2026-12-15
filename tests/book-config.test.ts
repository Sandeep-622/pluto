import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getConfig } from "@api/server/config";
import { supplementBookIds } from "@api/server/book-releases";

beforeEach(() => {
  for (const [key, value] of Object.entries({
    AZURE_OPENAI_ENDPOINT: "https://model.example.test",
    AZURE_OPENAI_API_KEY: "synthetic-test-key", AZURE_OPENAI_CHAT_DEPLOYMENT: "test",
    AZURE_SEARCH_ENDPOINT: "https://search.example.test",
    AZURE_SEARCH_API_KEY: "synthetic-test-key", AZURE_SEARCH_INDEX: "native",
    GOOGLE_CLIENT_ID: "synthetic-test-client",
    ENABLE_BOOK_VISUALS: "false", ENABLE_BOOK_OCR_EVIDENCE: "false", BOOK_VISUAL_RELEVANCE_METHOD: "cosine-vector-debug-v1"
  })) vi.stubEnv(key, value);
  for (const key of ["BOOK_SUPPLEMENT_INDEX", "BOOK_SUPPLEMENT_RELEASE", "BOOK_SUPPLEMENT_SOURCE_SHA256", "BOOK_SUPPLEMENT_BOOK_ID",
    "BOOK_VISUAL_MIN_SCORE", "BOOK_VISUAL_MIN_COSINE_SIMILARITY", "BOOK_ASSET_CONNECTION_STRING",
    "BOOK_ASSET_CONTAINER", "AZURE_OPENAI_EMBEDDING_DEPLOYMENT", "BOOK_SUPPLEMENT_REGISTRY"]) vi.stubEnv(key, undefined);
});
afterEach(() => vi.unstubAllEnvs());

it("keeps an existing deployment compatible with both supplement features disabled", () => {
  expect(getConfig()).toMatchObject({ ENABLE_BOOK_VISUALS: "false", ENABLE_BOOK_OCR_EVIDENCE: "false" });
});

it("fails visibly rather than silently disabling incomplete enabled configuration", () => {
  vi.stubEnv("ENABLE_BOOK_VISUALS", "true");
  expect(() => getConfig()).toThrow("not configured");
});

it("requires an explicit active release but no image-storage credentials for OCR alone", () => {
  for (const [key, value] of Object.entries({
    ENABLE_BOOK_OCR_EVIDENCE: "true", BOOK_SUPPLEMENT_INDEX: "supplements",
    BOOK_SUPPLEMENT_RELEASE: "a".repeat(64), BOOK_SUPPLEMENT_SOURCE_SHA256: "b".repeat(64),
    BOOK_SUPPLEMENT_BOOK_ID: "khanna-dermatology-std", AZURE_OPENAI_EMBEDDING_DEPLOYMENT: "embedding"
  })) vi.stubEnv(key, value);
  expect(getConfig().ENABLE_BOOK_OCR_EVIDENCE).toBe("true");
  vi.stubEnv("BOOK_SUPPLEMENT_RELEASE", "unvalidated-release");
  expect(() => getConfig()).toThrow("not configured");
});

it("does not allow the chat cleanup container to hold shared book assets", () => {
  vi.stubEnv("BOOK_ASSET_CONTAINER", "pluto-chat-blobs");
  expect(() => getConfig()).toThrow("not configured");
});

function enableVisuals() {
  for (const [key, value] of Object.entries({
    ENABLE_BOOK_VISUALS: "true", BOOK_SUPPLEMENT_INDEX: "supplements",
    BOOK_SUPPLEMENT_RELEASE: "a".repeat(64), BOOK_SUPPLEMENT_SOURCE_SHA256: "b".repeat(64),
    BOOK_SUPPLEMENT_BOOK_ID: "khanna-dermatology-std", AZURE_OPENAI_EMBEDDING_DEPLOYMENT: "embedding",
    BOOK_ASSET_CONNECTION_STRING: "synthetic-connection", BOOK_ASSET_CONTAINER: "book-assets"
  })) vi.stubEnv(key, value);
}

it("requires a separately calibrated cosine threshold instead of reinterpreting a legacy RRF value", () => {
  enableVisuals();
  expect(() => getConfig()).toThrow("not configured");
  vi.stubEnv("BOOK_VISUAL_MIN_SCORE", "0.025");
  expect(() => getConfig()).toThrow("not configured");
  vi.stubEnv("BOOK_VISUAL_MIN_COSINE_SIMILARITY", "0.8");
  expect(() => getConfig()).toThrow("not configured");
  vi.stubEnv("BOOK_VISUAL_MIN_SCORE", undefined);
  expect(getConfig().BOOK_VISUAL_MIN_COSINE_SIMILARITY).toBe(0.8);
});

it.each(["", "  ", "2", "NaN"])("does not silently coerce invalid cosine configuration %j into a default", (value) => {
  enableVisuals();
  vi.stubEnv("BOOK_VISUAL_MIN_COSINE_SIMILARITY", value);
  expect(() => getConfig()).toThrow("not configured");
});

it("accepts an explicit zero cosine threshold without treating it as absent", () => {
  enableVisuals();
  vi.stubEnv("BOOK_VISUAL_MIN_COSINE_SIMILARITY", "0");
  expect(getConfig().BOOK_VISUAL_MIN_COSINE_SIMILARITY).toBe(0);
});

function enableRegistry() {
  enableVisuals();
  for (const key of ["BOOK_SUPPLEMENT_RELEASE", "BOOK_SUPPLEMENT_SOURCE_SHA256", "BOOK_SUPPLEMENT_BOOK_ID"]) vi.stubEnv(key, undefined);
  const books = Object.fromEntries(["khanna-dermatology-std", "pathoma-pathology"].map((id, index) => [id, {
    release_id: String(index + 1).repeat(64), source_sha256: "b".repeat(64), records_sha256: "c".repeat(64),
    review_sha256: "d".repeat(64), record_count: 2, min_cosine_similarity: 0.6 + index / 10
  }]));
  vi.stubEnv("BOOK_SUPPLEMENT_REGISTRY", JSON.stringify({ schema_version: 1, books }));
  return books;
}

it("requires explicit query-aware mode and refuses reusing old numeric cutoffs in that mode", () => {
  const books = enableRegistry();
  vi.stubEnv("BOOK_VISUAL_RELEVANCE_METHOD", "caption-relevance-v2");
  expect(() => getConfig()).toThrow("not configured");
  const uncalibrated = Object.fromEntries(Object.entries(books).map(([id, release]) => [id, { ...release, min_cosine_similarity: undefined }]));
  vi.stubEnv("BOOK_SUPPLEMENT_REGISTRY", JSON.stringify({ schema_version: 1, books: uncalibrated }));
  expect(getConfig().BOOK_VISUAL_RELEVANCE_METHOD).toBe("caption-relevance-v2");
  vi.stubEnv("BOOK_VISUAL_RELEVANCE_METHOD", "cosine-vector-debug-v1");
  expect(() => getConfig()).toThrow("not configured");
});

it("rejects the retired copied-quote method instead of silently reusing its activation", () => {
  vi.stubEnv("BOOK_VISUAL_RELEVANCE_METHOD", "caption-relevance-v1");
  expect(() => getConfig()).toThrow("not configured");
});

it("loads multiple source-bound releases and requires a separately calibrated cutoff for each", () => {
  const books = enableRegistry();
  expect(getConfig().BOOK_SUPPLEMENT_REGISTRY?.books).toEqual(books);
  const uncalibrated = { ...books["pathoma-pathology"], min_cosine_similarity: undefined };
  vi.stubEnv("BOOK_SUPPLEMENT_REGISTRY", JSON.stringify({ schema_version: 1, books: { ...books, "pathoma-pathology": uncalibrated } }));
  expect(() => getConfig()).toThrow("not configured");
  vi.stubEnv("ENABLE_BOOK_VISUALS", "false");
  vi.stubEnv("ENABLE_BOOK_OCR_EVIDENCE", "true");
  expect(getConfig().ENABLE_BOOK_OCR_EVIDENCE).toBe("true");
});

it.each(["BOOK_SUPPLEMENT_RELEASE", "BOOK_SUPPLEMENT_BOOK_ID", "BOOK_VISUAL_MIN_COSINE_SIMILARITY"])("refuses ambiguous legacy/registry setting %s", (key) => {
  enableRegistry();
  vi.stubEnv(key, key === "BOOK_SUPPLEMENT_RELEASE" ? "a".repeat(64) : key === "BOOK_SUPPLEMENT_BOOK_ID" ? "khanna-dermatology-std" : "0.5");
  expect(() => getConfig()).toThrow("not configured");
});

it.each(["malformed", "unknown", "duplicate-release", "empty", "wrong-version", "extra-field", "invalid-cutoff"])("rejects an invalid %s registry", (kind) => {
  const books = enableRegistry();
  let value: unknown = { schema_version: 1, books };
  if (kind === "unknown") value = { schema_version: 1, books: { "not-a-supported-book": books["pathoma-pathology"] } };
  if (kind === "duplicate-release") books["pathoma-pathology"].release_id = books["khanna-dermatology-std"].release_id;
  if (kind === "empty") value = { schema_version: 1, books: {} };
  if (kind === "wrong-version") value = { schema_version: 2, books };
  if (kind === "extra-field") value = { schema_version: 1, books, storage_url: "https://not-allowed.test" };
  if (kind === "invalid-cutoff") books["pathoma-pathology"].min_cosine_similarity = 2;
  vi.stubEnv("BOOK_SUPPLEMENT_REGISTRY", kind === "malformed" ? "not-json" : JSON.stringify(value));
  expect(() => getConfig()).toThrow("not configured");
});

it("supports all fourteen selected books but not a known quarantined catalogue source", () => {
  const template = enableRegistry()["pathoma-pathology"];
  const books = Object.fromEntries(supplementBookIds.map((id, index) => [id, { ...template, release_id: index.toString(16).padStart(64, "0") }]));
  vi.stubEnv("BOOK_SUPPLEMENT_REGISTRY", JSON.stringify({ schema_version: 1, books }));
  expect(Object.keys(getConfig().BOOK_SUPPLEMENT_REGISTRY!.books)).toHaveLength(14);
  vi.stubEnv("BOOK_SUPPLEMENT_REGISTRY", JSON.stringify({ schema_version: 1, books: { "fitzpatrick-dermatology": template } }));
  expect(() => getConfig()).toThrow("not configured");
});
