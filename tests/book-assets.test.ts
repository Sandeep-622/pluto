import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { HttpRequest } from "@azure/functions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bookCatalog, indexedMetadata } from "@api/server/book-catalog";
import type { BookReleaseRegistry } from "@api/server/book-releases";

const config = vi.hoisted(() => ({
  CHAT_ENABLED: "true" as const, ENABLE_WEB_SEARCH: "false" as const, GOOGLE_CLIENT_ID: "test-client",
  ENABLE_BOOK_VISUALS: "true",
  BOOK_SUPPLEMENT_RELEASE: "a".repeat(64), BOOK_SUPPLEMENT_SOURCE_SHA256: "b".repeat(64),
  BOOK_SUPPLEMENT_BOOK_ID: "khanna-dermatology-std", BOOK_SUPPLEMENT_INDEX: "supplements",
  BOOK_ASSET_CONNECTION_STRING: "private-test", BOOK_ASSET_CONTAINER: "book-assets",
  AZURE_SEARCH_ENDPOINT: "https://search.example.test", AZURE_SEARCH_API_KEY: "test",
  AZURE_SEARCH_API_VERSION: "test", BOOK_SUPPLEMENT_REGISTRY: undefined as BookReleaseRegistry | undefined
}));
const blob = vi.hoisted(() => ({ download: vi.fn(), getContainerClient: vi.fn(), getBlockBlobClient: vi.fn() }));
vi.mock("@api/server/config", () => ({ getConfig: () => config }));
vi.mock("@azure/storage-blob", () => ({ BlobServiceClient: { fromConnectionString: () => ({ getContainerClient: blob.getContainerClient }) } }));
import { getBookAsset } from "@api/server/book-assets";
import { createHandlers } from "@api/http";

const request = { id: "c".repeat(64), releaseId: config.BOOK_SUPPLEMENT_RELEASE, variant: "thumbnail" as const };
const bytes = Buffer.from([255, 216, 255, 1, 255, 217]);
const book = bookCatalog.find((book) => book.bookId === config.BOOK_SUPPLEMENT_BOOK_ID)!;
const record = {
  ...indexedMetadata(book), id: request.id, release_id: request.releaseId,
  source_sha256: config.BOOK_SUPPLEMENT_SOURCE_SHA256, allowed_audience: "all_authenticated",
  title: "Synthetic fixture", edition: "unknown", physical_page: 25,
  record_type: "visual", review_status: "retrieval-approved", kind: "figure", caption: "Synthetic",
  thumbnail_bytes: bytes.length, thumbnail_sha256: createHash("sha256").update(bytes).digest("hex")
};
let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;
beforeEach(() => {
  vi.clearAllMocks();
  config.ENABLE_BOOK_VISUALS = "true";
  config.BOOK_SUPPLEMENT_REGISTRY = undefined;
  fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ value: [record] }));
  vi.stubGlobal("fetch", fetcher);
  blob.getContainerClient.mockReturnValue({ getBlockBlobClient: blob.getBlockBlobClient });
  blob.getBlockBlobClient.mockReturnValue({ download: blob.download });
  blob.download.mockImplementation(async () => ({ contentLength: bytes.length, readableStreamBody: Readable.from([bytes]) }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("private, release-bound assets", () => {
  function multiBook() {
    config.BOOK_SUPPLEMENT_REGISTRY = { schema_version: 1, books: {
      "khanna-dermatology-std": { release_id: record.release_id, source_sha256: record.source_sha256,
        records_sha256: "3".repeat(64), review_sha256: "4".repeat(64), record_count: 1, min_cosine_similarity: 0.8 },
      "pathoma-pathology": { release_id: "1".repeat(64), source_sha256: "2".repeat(64),
        records_sha256: "5".repeat(64), review_sha256: "6".repeat(64), record_count: 1, min_cosine_similarity: 0.6 }
    } };
    return { ...record, ...indexedMetadata(bookCatalog.find((book) => book.bookId === "pathoma-pathology")!),
      release_id: "1".repeat(64), source_sha256: "2".repeat(64), id: "7".repeat(64) };
  }

  it("resolves a second active book only in its own exact release and retires it before storage access", async () => {
    const other = multiBook(), input = { ...request, releaseId: other.release_id, id: other.id };
    fetcher.mockResolvedValueOnce(Response.json({ value: [other] }));
    expect(await getBookAsset(input)).toEqual(bytes);
    expect(blob.getBlockBlobClient).toHaveBeenCalledWith(`${other.release_id}/${record.thumbnail_sha256}.jpg`);
    const filter = JSON.parse(String(fetcher.mock.calls[0][1]?.body)).filter;
    expect(filter).toContain("book_id eq 'pathoma-pathology'");
    expect(filter).not.toContain("khanna-dermatology-std");
    delete config.BOOK_SUPPLEMENT_REGISTRY!.books["pathoma-pathology"];
    expect(await getBookAsset(input)).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(blob.download).toHaveBeenCalledTimes(1);
  });

  it("rejects another active release returned for the requested asset, even when both pass the active registry", async () => {
    const other = multiBook();
    fetcher.mockResolvedValueOnce(Response.json({ value: [{ ...other, id: request.id }] }));
    await expect(getBookAsset(request)).rejects.toThrow("Asset approval mismatch");
    expect(blob.download).not.toHaveBeenCalled();
  });

  it("only downloads an approved deterministic path and verifies exact bytes/hash", async () => {
    expect(await getBookAsset(request)).toEqual(bytes);
    expect(blob.getContainerClient).toHaveBeenCalledWith("book-assets");
    expect(blob.getBlockBlobClient).toHaveBeenCalledWith(`${request.releaseId}/${record.thumbnail_sha256}.jpg`);
    expect(blob.download).toHaveBeenCalledWith(0, bytes.length + 1, expect.objectContaining({ abortSignal: expect.any(AbortSignal) }));
  });

  it("does not fetch disabled, retired or missing assets", async () => {
    config.ENABLE_BOOK_VISUALS = "false";
    expect(await getBookAsset(request)).toBeUndefined();
    config.ENABLE_BOOK_VISUALS = "true";
    expect(await getBookAsset({ ...request, releaseId: "0".repeat(64) })).toBeUndefined();
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockResolvedValueOnce(Response.json({ value: [] }));
    expect(await getBookAsset(request)).toBeUndefined();
    expect(blob.download).not.toHaveBeenCalled();
  });

  it.each([
    { ...record, id: "0".repeat(64) }, { ...record, review_status: "quarantined" },
    { ...record, release_id: "0".repeat(64) }, { ...record, allowed_audience: "anonymous" }
  ])("rejects a provider record outside the active manifest", async (row) => {
    fetcher.mockResolvedValueOnce(Response.json({ value: [row] }));
    await expect(getBookAsset(request)).rejects.toThrow();
    expect(blob.download).not.toHaveBeenCalled();
  });

  it.each([
    { contentLength: bytes.length + 1, content: bytes },
    { contentLength: bytes.length, content: Buffer.from([255, 216, 255, 2, 255, 217]) },
    { contentLength: bytes.length, content: bytes.subarray(0, -1) },
    { contentLength: bytes.length, content: Buffer.concat([bytes, Buffer.from([1])]) }
  ])("fails closed on oversized, changed or truncated image data", async ({ contentLength, content }) => {
    blob.download.mockResolvedValueOnce({ contentLength, readableStreamBody: Readable.from([content]) });
    await expect(getBookAsset(request)).rejects.toThrow();
  });
});

describe("authenticated asset HTTP boundary", () => {
  const verifyAuth = vi.fn(async () => ({ sub: "reader", email: "reader@example.test", name: "Reader" }));
  const assetProvider = vi.fn(getBookAsset);
  const handlers = createHandlers({
    getConfig: () => config, runChat: vi.fn(), reserveRequest: vi.fn(),
    verifyAuth, getBookAsset: assetProvider
  });
  function http(authorization = "Bearer valid", params = { ...request }, query = "", origin = "http://localhost:3201") {
    return new HttpRequest({
      method: "GET", url: `http://localhost:7071/api/book-assets/${params.releaseId}/${params.id}/${params.variant}${query}`,
      headers: { origin, ...(authorization ? { authorization } : {}) }, params
    });
  }
  beforeEach(() => {
    vi.stubEnv("ALLOWED_ORIGINS", "http://localhost:3201");
    verifyAuth.mockResolvedValue({ sub: "reader", email: "reader@example.test", name: "Reader" });
    assetProvider.mockImplementation(getBookAsset);
  });

  it("requires authentication and configured exact origins before touching storage", async () => {
    expect((await handlers.bookAssets(http(""))).status).toBe(401);
    verifyAuth.mockRejectedValueOnce(new Error("Expired"));
    expect((await handlers.bookAssets(http())).status).toBe(401);
    expect((await handlers.bookAssets(http("Bearer valid", request, "", "http://localhost:3201.evil.test"))).status).toBe(403);
    expect(assetProvider).not.toHaveBeenCalled();
    expect(blob.download).not.toHaveBeenCalled();
  });

  it("rejects traversal and token/query-string asset access", async () => {
    expect((await handlers.bookAssets(http("Bearer valid", { ...request, id: "../secrets" }))).status).toBe(400);
    expect((await handlers.bookAssets(http("Bearer valid", request, "?token=not-allowed"))).status).toBe(400);
    expect(assetProvider).not.toHaveBeenCalled();
  });

  it("returns bounded private binary content and explicit retired/provider errors", async () => {
    const response = await handlers.bookAssets(http());
    expect(response.status).toBe(200);
    expect(response.body).toEqual(bytes);
    expect(response.headers).toMatchObject({ "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    assetProvider.mockResolvedValueOnce(undefined);
    expect((await handlers.bookAssets(http())).status).toBe(404);
    assetProvider.mockRejectedValueOnce(new Error("Provider unavailable"));
    expect((await handlers.bookAssets(http())).status).toBe(503);
  });
});
