import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { spawnSync } from "node:child_process";
import { bookCatalog, indexedMetadata } from "@api/server/book-catalog";
import { getConfig } from "@api/server/config";
import { digest, sha, cleanup, runtimeContracts } from "../apps/api/scripts/book-visual-pilot.mjs";
import {
  loadLibraryPackage, measureLibrary, validateLibraryApproval, LibraryLedger,
  publishLibrary, verifyLibrary, evaluateLibrary, prepareLibraryActivation, LibraryCloud
} from "../apps/api/scripts/book-visual-library.mjs";

const folders: string[] = [];
beforeAll(async () => {
  vi.stubGlobal("fetch", () => { throw new Error("Network forbidden during runtime compilation"); });
  try { await runtimeContracts(); } finally { vi.unstubAllGlobals(); }
});
afterEach(() => {
  vi.unstubAllGlobals(); vi.unstubAllEnvs();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});
function fixture(copies = 1) {
  const folder = mkdtempSync(join(tmpdir(), "pluto-book-library-"));
  folders.push(folder);
  const run = join(folder, "run"), pkg = join(folder, "package");
  mkdirSync(run); mkdirSync(join(pkg, "reviews"), { recursive: true });
  const books = ["khanna-dermatology-std", "pathoma-pathology"].map((id) => bookCatalog.find((book) => book.bookId === id)!);
  const assets = books.map((_book, index) => {
    const bytes = Buffer.from([255, 216, 255, index + 1, 255, 217]), release = String(index + 1).repeat(64);
    mkdirSync(join(pkg, "assets", release), { recursive: true });
    writeFileSync(join(pkg, "assets", release, `${sha(bytes)}.jpg`), bytes);
    return { path: `${release}/${sha(bytes)}.jpg`, sha256: sha(bytes), bytes: bytes.length };
  });
  const records = Array.from({ length: copies }, (_value, occurrence) => books.map((book, index) => ({
    ...indexedMetadata(book), id: copies === 1 ? String(index + 3).repeat(64) : sha(`fixture-${index}-${occurrence}`),
    release_id: String(index + 1).repeat(64), source_sha256: "a".repeat(64),
    title: `Synthetic fixture ${index}`, edition: "unknown", physical_page: 1, record_type: "visual", review_status: "retrieval-approved",
    allowed_audience: "all_authenticated", kind: "figure", caption: `Synthetic caption ${index}`, retrieval_text: `Synthetic caption ${index}`,
    thumbnail_sha256: assets[index].sha256, display_sha256: assets[index].sha256,
    thumbnail_bytes: assets[index].bytes, display_bytes: assets[index].bytes
  }))).flat().sort((a, b) => a.id.localeCompare(b.id));
  const reviews = books.map((book, index) => ({
    release_id: String(index + 1).repeat(64), rights: { all_authenticated: true, basis: "Synthetic fixture" }, prose: [],
    pages: [{ page: 1, preview_sha256: "b".repeat(64), disposition: "reviewed" }],
    visuals: records.filter((record) => record.book_id === book.bookId).map((record) => ({
      id: record.id, status: "retrieval-approved", caption: record.caption, kind: record.kind,
      record_sha256: "c".repeat(64), raw_caption_sha256: "d".repeat(64), caption_word_indices: [0], source_review_note: "Checked synthetic source" }))
  }));
  const registry = { schema_version: 1, books: Object.fromEntries(books.map((book, index) => [book.bookId, {
    release_id: String(index + 1).repeat(64), source_sha256: "a".repeat(64), records_sha256: "e".repeat(64),
    review_sha256: digest(reviews[index]), record_count: copies
  }])) };
  const filterable = ["id", "release_id", "source_sha256", "book_id", "review_status", "record_type", "allowed_audience", "population_scope", "metadata_version", "metadata_status"];
  const schema = {
    name: "pluto-book-supplements-library-1234abcd",
    fields: [...Object.entries(records[0]).map(([name, value]) => ({
      name, type: Array.isArray(value) ? "Collection(Edm.String)" : typeof value === "number" ? "Edm.Int32" : "Edm.String",
      ...(filterable.includes(name) ? { filterable: true } : {}), ...(name === "id" ? { key: true } : {})
    })), { name: "text_vector", type: "Collection(Edm.Single)", searchable: true, dimensions: 1536, retrievable: false, vectorSearchProfile: "vectors" }],
    vectorSearch: { profiles: [{ name: "vectors", algorithm: "cosine" }], algorithms: [{ name: "cosine", kind: "hnsw", hnswParameters: { metric: "cosine" } }] }
  };
  const inputs = records.map((record) => {
    const text = `${record.title}\nPhysical PDF page 1\n${record.retrieval_text}`;
    return { id: record.id, text, sha256: sha(text) };
  });
  const packageId = digest({ registry, records, embedding_inputs: inputs, search_schema: schema });
  const json = (name: string, value: unknown) => writeFileSync(join(pkg, name), JSON.stringify(value));
  json("active-releases.json", registry); json("search-schema.json", schema); json("embedding-inputs.json", inputs);
  json("asset-manifest.json", assets);
  json("deployment-handoff.json", { schema_version: 1, package_id: packageId, deployment_ready: false, network_requests: 0,
    embedding_model: "text-embedding-3-small", vector_dimensions: 1536, search_index: schema.name, visual_records: records.length,
    unique_assets: assets.length, unique_asset_bytes: assets.reduce((sum, asset) => sum + asset.bytes, 0) });
  books.forEach((book, index) => json(`reviews/${book.bookId}.json`, reviews[index]));
  writeFileSync(join(pkg, "search-documents.jsonl"), records.map((record) => JSON.stringify(record)).join("\n") + "\n");
  const benchmark = { schema_version: 1, package_id: packageId, questions: books.map((book) => records.find((record) => record.book_id === book.bookId)!).flatMap((record) => ["calibration", "check"].flatMap((split) =>
    Array.from({ length: 4 }, (_value, index) => ({ id: `${record.book_id}-${split}-${index}`, book_id: record.book_id, split,
      question: `${record.book_id} ${split} ${index < 2 ? "positive" : "negative"} ${index}`,
      expected_ids: index < 2 ? [record.id] : [], allowed_ids: index < 2 ? [record.id] : [], source_review_note: "Reviewed synthetic fixture rubric" })))) };
  return { folder, run, pkg, records, assets, registry, reviews, schema, packageId, benchmark, json };
}
async function staged(copies = 1, method?: string) {
  const f = fixture(copies), manifest = await loadLibraryPackage(f.pkg);
  const measurements = measureLibrary(manifest, f.benchmark, { encode: (text: string) => Array.from(text) }, method);
  const approval = {
    schema_version: 1, approved: true, package_id: manifest.package_id, measurements_sha256: digest(measurements),
    index_name: manifest.index_name, container: manifest.container, expires_at: "2099-01-01",
    max_observed_search_cu_hours: 1, cost: { estimate_inr: 1, ceiling_inr: 2, invoice_hard_stop: false,
      excludes_existing_resource_charges: true, pricing_basis: "Synthetic fixture" },
    retention: { decision: "retain-until-release-decision", soft_deleted_bytes_may_be_billed: true }
  };
  const ledger = new LibraryLedger(f.run, manifest, measurements, approval), vector = Array.from({ length: 1536 }, () => 0.01);
  let ownedSchema: Record<string, unknown> | undefined, exists = false;
  const indexed: typeof manifest.documents = [];
  const cloud = {
    relevance: vi.fn<(prompt: { id: string; question: string }, records: unknown[]) => Promise<unknown[]>>(async () => []),
    marker: () => `book-library:${manifest.package_id}:${ledger.state.ownership_token}`,
    search: vi.fn(async (method: string, suffix = "", body?: { value?: typeof indexed; debug?: string; search?: string; top?: number; filter?: string }): Promise<Record<string, unknown> | undefined> => {
      if (suffix === "/docs/index") { indexed.push(...body!.value!); return { value: body!.value!.map((record) => ({ key: record.id, status: true })) }; }
      if (suffix === "/docs/search") {
        if (body?.debug) return { value: f.records.map((record) => ({
          ...record, "@search.score": 0.03, "@search.documentDebugInfo": { vectors: { subscores: { vectors: [{
            text_vector: { vectorSimilarity: body.search!.includes(record.book_id) && body.search!.includes("positive") ? 0.9 : 0.2 }
          }] } } }
        })) };
        const selected = body?.filter ? indexed.filter((record) => body.filter!.includes(String(record.id))) : indexed;
        return { "@odata.count": selected.length, value: body?.top === 0 ? [] : selected };
      }
      if (method === "PUT") { ownedSchema = body; return body; }
      if (method === "DELETE") { ownedSchema = undefined; return {}; }
      return ownedSchema;
    }),
    blob: vi.fn(async (_kind: string, operation: () => Promise<unknown>) => operation()),
    embeddings: vi.fn(async (inputs: string[]) => inputs.map(() => vector)),
    container: {
      exists: vi.fn(async () => exists), create: vi.fn(async () => { exists = true; }), delete: vi.fn(async () => { exists = false; }),
      getAccessPolicy: vi.fn(async () => ({})),
      getProperties: vi.fn(async () => ({ metadata: { pilot_package: manifest.package_id, pilot_run: ledger.state.ownership_token }, etag: "test" })),
      getBlockBlobClient: vi.fn(() => ({ uploadData: vi.fn(async () => ({})) })),
      getBlobClient: vi.fn((path: string) => ({ download: vi.fn(async () => {
        const bytes = readFileSync(join(f.pkg, "assets", path));
        return { contentLength: bytes.length, readableStreamBody: Readable.from([bytes]) };
      }) }))
    }
  };
  return { ...f, manifest, measurements, approval, ledger, cloud };
}

it("admits reviewed multi-book packages and measures all document/query inputs with zero network", async () => {
  const network = vi.fn(() => { throw new Error("Network forbidden"); }); vi.stubGlobal("fetch", network);
  const f = await staged();
  expect(f.manifest.registry).toEqual(f.registry);
  expect(f.measurements.network_requests).toBe(0);
  expect(f.measurements.operation_limits.embedding_inputs).toBe(18);
  expect(network).not.toHaveBeenCalled();
});

it("binds the added relevance requests to fresh measurements and refuses old or exhausted allowances", async () => {
  const f = await staged(), next = measureLibrary(f.manifest, f.benchmark, { encode: (text: string) => Array.from(text) }, "caption-relevance-v2");
  expect(next.operation_limits).toMatchObject({ relevance_requests: 16, relevance_output_tokens: 38400, relevance_input_bytes: 2097152 });
  expect(() => validateLibraryApproval(f.approval, f.manifest, next)).toThrow("approval");
  const copiedQuoteMeasurement = { ...next, visual_relevance_method: "caption-relevance-v1" };
  expect(() => validateLibraryApproval({ ...f.approval, measurements_sha256: digest(copiedQuoteMeasurement) }, f.manifest, next)).toThrow("approval");
  expect(() => f.ledger.reserve("relevance", { model: "gpt-6-luna", input_bytes: 100, output_tokens: 2400 })).toThrow("unapproved");
  const approved = await staged(1, "caption-relevance-v2");
  for (let index = 0; index < 16; index++) approved.ledger.reserve("relevance", { model: "gpt-6-luna", input_bytes: 100, output_tokens: 2400 });
  expect(() => approved.ledger.reserve("relevance", { model: "gpt-6-luna", input_bytes: 100, output_tokens: 2400 })).toThrow("exhausted");
});

it("checks actual bounded relevance transport, freezes query-aware calibration and creates only disabled activation", async () => {
  const f = await staged(1, "caption-relevance-v2"), network = vi.fn<typeof fetch>(async (_url, init) => {
    const input = JSON.parse(JSON.parse(String(init?.body)).input);
    const matches = input.question.includes("positive") ? input.candidates
      .filter((record: { book_id: string }) => input.question.includes(record.book_id))
      .map((record: { id: string; spans: { ref: string }[] }) => ({ id: record.id, source_refs: [record.spans[0].ref] })) : [];
    return Response.json({ status: "completed", usage: { input_tokens: 80, output_tokens: 24 },
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ matches }) }] }] });
  });
  const real = new LibraryCloud(f.manifest, f.ledger, {
    AZURE_SEARCH_ENDPOINT: "https://pluto-ai-search.search.windows.net/",
    AZURE_SEARCH_API_KEY: "synthetic", AZURE_OPENAI_ENDPOINT: "https://pluto-openai-936638.openai.azure.com/",
    AZURE_OPENAI_API_KEY: "synthetic", AZURE_OPENAI_EMBEDDING_DEPLOYMENT: "pluto-text-embedding-3-small",
    AZURE_OPENAI_CHAT_DEPLOYMENT: "gpt-6-luna",
    BOOK_ASSET_CONNECTION_STRING: `DefaultEndpointsProtocol=https;AccountName=plutostorageaccount0;AccountKey=${Buffer.alloc(64).toString("base64")};EndpointSuffix=core.windows.net`
  }, network);
  f.cloud.relevance.mockImplementation((prompt, records) => real.relevance(prompt, records));
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  await verifyLibrary(f.run, f.manifest, f.ledger, f.cloud);
  const report = await evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud);
  expect(report.fixed_checks_passed).toBe(true);
  expect(report.cutoffs).toEqual({});
  expect(f.ledger.state.relevance_usage).toEqual({ input_tokens: 1280, output_tokens: 384 });
  expect(network).toHaveBeenCalledTimes(16);
  expect(JSON.parse(readFileSync(join(f.run, "relevance-response-0.json"), "utf8"))).toMatchObject({ prompt_id: f.benchmark.questions[0].id });
  const activation = await prepareLibraryActivation(f.run, f.manifest, f.benchmark, f.ledger);
  expect(activation.settings).toMatchObject({ BOOK_VISUAL_RELEVANCE_METHOD: "caption-relevance-v2",
    ENABLE_BOOK_VISUALS: "false", ENABLE_BOOK_OCR_EVIDENCE: "false", AZURE_OPENAI_CHAT_DEPLOYMENT: "gpt-6-luna" });
  expect(Object.values(activation.registry.books).every((release) => release.min_cosine_similarity === undefined)).toBe(true);
});

it("stops a failed query-aware calibration before any fixed check and refuses repeating the attempt", async () => {
  const f = await staged(1, "caption-relevance-v2");
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  await verifyLibrary(f.run, f.manifest, f.ledger, f.cloud);
  await expect(evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud)).rejects.toThrow("Query-aware calibration failed");
  expect(f.cloud.relevance).toHaveBeenCalledTimes(8);
  expect(f.ledger.state.evaluation_attempts).toHaveLength(8);
  await expect(evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud)).rejects.toThrow("cannot be repeated");
  await expect(prepareLibraryActivation(f.run, f.manifest, f.benchmark, f.ledger)).rejects.toThrow();
});

it.each(["caption", "asset", "review", "input", "extra-asset"])("rejects package %s tampering before cloud construction", async (kind) => {
  const f = fixture();
  if (kind === "caption") { f.records[0].caption = "Changed"; writeFileSync(join(f.pkg, "search-documents.jsonl"), f.records.map((record) => JSON.stringify(record)).join("\n")); }
  if (kind === "asset") writeFileSync(join(f.pkg, "assets", f.assets[0].path), Buffer.alloc(f.assets[0].bytes));
  if (kind === "review") { f.reviews[0].rights.all_authenticated = false; f.json(`reviews/${f.records[0].book_id}.json`, f.reviews[0]); }
  if (kind === "input") f.json("embedding-inputs.json", []);
  if (kind === "extra-asset") f.json("asset-manifest.json", [...f.assets, f.assets[0]]);
  await expect(loadLibraryPackage(f.pkg)).rejects.toThrow();
});

it("requires fresh library-specific scope/cost approval and refuses the five-pair pilot's approval shape", async () => {
  const f = await staged();
  expect(() => validateLibraryApproval(f.approval, f.manifest, f.measurements)).not.toThrow();
  for (const approval of [
    { ...f.approval, measurements_sha256: "0".repeat(64) }, { ...f.approval, expires_at: "2000-01-01" },
    { ...f.approval, cost: { ...f.approval.cost, ceiling_inr: 0 } }, { ...f.approval, retention: {} },
    { approved: true, package_id: f.manifest.package_id }
  ]) expect(() => validateLibraryApproval(approval, f.manifest, f.measurements)).toThrow();
  expect(f.cloud.search).not.toHaveBeenCalled();
});

it("reserves uncertain calls before sending, exhausts bounded attempts and rejects stale ledgers", async () => {
  const f = await staged(), operation = vi.fn(async () => { throw new Error("Uncertain"); });
  await expect(f.ledger.request("search_write", {}, operation)).rejects.toThrow("Uncertain");
  expect(f.ledger.state.operations[0].status).toBe("uncertain");
  for (let index = 1; index < f.measurements.operation_limits.search_write; index++) f.ledger.reserve("search_write");
  expect(() => f.ledger.reserve("search_write")).toThrow("exhausted");
  expect(() => new LibraryLedger(f.run, f.manifest, { ...f.measurements, query_tokens: 0 }, f.approval)).toThrow("stale");
});

it("publishes, reconciles every record/vector/asset and prepares disabled settings only after per-book frozen checks", async () => {
  const f = await staged();
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  expect(f.cloud.embeddings).toHaveBeenCalledTimes(1);
  await expect(publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud)).rejects.toThrow("cannot be repeated");
  await verifyLibrary(f.run, f.manifest, f.ledger, f.cloud);
  const report = await evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud);
  expect(report.fixed_checks_passed).toBe(true);
  expect(report.cutoffs).toEqual({ "khanna-dermatology-std": 0.55, "pathoma-pathology": 0.55 });
  await expect(evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud)).rejects.toThrow("cannot be repeated");
  const activation = await prepareLibraryActivation(f.run, f.manifest, f.benchmark, f.ledger);
  expect(activation.settings).toMatchObject({ ENABLE_BOOK_VISUALS: "false", ENABLE_BOOK_OCR_EVIDENCE: "false" });
  expect(activation.remaining_gates).toContain("Real signed-in app acceptance");
  for (const [key, value] of Object.entries({
    ...activation.settings, ENABLE_BOOK_VISUALS: "true", BOOK_ASSET_CONNECTION_STRING: "synthetic-connection",
    AZURE_OPENAI_ENDPOINT: "https://model.example.test", AZURE_OPENAI_API_KEY: "synthetic-key",
    AZURE_OPENAI_CHAT_DEPLOYMENT: "fixture", AZURE_SEARCH_ENDPOINT: "https://search.example.test",
    AZURE_SEARCH_API_KEY: "synthetic-key", AZURE_SEARCH_INDEX: "native", GOOGLE_CLIENT_ID: "synthetic-client"
  })) vi.stubEnv(key, value);
  expect(getConfig().BOOK_SUPPLEMENT_REGISTRY).toEqual(activation.registry);
});

it.each(["cosine", "euclidean"])("handles server-populated HNSW defaults without accepting changed metric %s", async (metric) => {
  const f = await staged(), original = f.cloud.search.getMockImplementation()!;
  f.cloud.search.mockImplementation(async (method, suffix, body) => {
    const result = await original(method, suffix, body);
    if (suffix || !result || !["PUT", "GET"].includes(method)) return result;
    return { ...result, vectorSearch: { ...f.schema.vectorSearch,
      algorithms: f.schema.vectorSearch.algorithms.map((algorithm) => ({ ...algorithm,
        hnswParameters: { m: 4, efConstruction: 400, efSearch: 500, ...algorithm.hnswParameters, metric }
      })) } };
  });
  if (metric !== "cosine") {
    await expect(publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud)).rejects.toThrow("create schema");
    expect(f.cloud.embeddings).not.toHaveBeenCalled();
    expect(f.cloud.container.getBlockBlobClient).not.toHaveBeenCalled();
    return;
  }
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  await verifyLibrary(f.run, f.manifest, f.ledger, f.cloud);
  expect(f.ledger.state.phase).toBe("verified");
  for (const name of ["created-schema-readback.json", "provisioning-schema-readback.json", "final-schema-readback.json"]) {
    expect(JSON.parse(readFileSync(join(f.run, name), "utf8")).vectorSearch.algorithms[0].hnswParameters)
      .toMatchObject({ metric: "cosine", m: 4, efConstruction: 400, efSearch: 500 });
  }
});

it("completes staging and frozen evaluation with expanded schemas and a null vector contribution", async () => {
  const f = await staged(), original = f.cloud.search.getMockImplementation()!;
  let firstQuery = true;
  f.cloud.search.mockImplementation(async (method, suffix, body) => {
    const result = await original(method, suffix, body);
    if (!suffix && result && ["PUT", "GET"].includes(method)) {
      return { ...result, vectorSearch: { ...f.schema.vectorSearch,
        algorithms: f.schema.vectorSearch.algorithms.map((algorithm) => ({ ...algorithm,
          hnswParameters: { m: 4, efConstruction: 400, efSearch: 500, ...algorithm.hnswParameters }
        })) } };
    }
    if (body?.debug && firstQuery) {
      firstQuery = false;
      return { value: f.records.map((record, index) => ({ ...record, "@search.documentDebugInfo": {
        vectors: { subscores: { vectors: [{ text_vector: index === 0 ? { vectorSimilarity: 0.9 } : null }] } }
      } })) };
    }
    return result;
  });
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  await verifyLibrary(f.run, f.manifest, f.ledger, f.cloud);
  const report = await evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud);
  expect(report.fixed_checks_passed).toBe(true);
  expect(report.rows[0]).toMatchObject({ records: [{ cosine_similarity: 0.9 }, { cosine_similarity: null }] });
  expect(JSON.parse(readFileSync(join(f.run, "evaluation-response-0.json"), "utf8"))
    .response.value[1]["@search.documentDebugInfo"].vectors.subscores.vectors[0].text_vector).toBeNull();
  const activation = await prepareLibraryActivation(f.run, f.manifest, f.benchmark, f.ledger);
  expect(activation.settings).toMatchObject({ ENABLE_BOOK_VISUALS: "false", ENABLE_BOOK_OCR_EVIDENCE: "false" });
});

it("does not publish over an existing target or accept partial indexing results", async () => {
  const f = await staged();
  f.cloud.search.mockResolvedValueOnce({ "@odata.etag": "other-owner" });
  await expect(publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud)).rejects.toThrow("already exists");
  expect(f.cloud.container.create).not.toHaveBeenCalled();
  const original = f.cloud.search.getMockImplementation()!;
  f.cloud.search.mockImplementation(async (method, suffix, body) => suffix === "/docs/index" ? { value: [] } : original(method, suffix, body));
  await expect(publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud)).rejects.toThrow("Partial");
  expect(f.ledger.state.phase).toBe("creating");
});

it("fails reconciliation on a vector mismatch and never prepares an activation", async () => {
  const f = await staged();
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  const original = f.cloud.search.getMockImplementation()!;
  f.cloud.search.mockImplementation(async (method, suffix, body) => {
    const result = await original(method, suffix, body);
    return suffix === "/docs/search" && body?.top !== 0
      ? { "@odata.count": 2, value: f.records.map((record) => ({ ...record, text_vector: Array(1536).fill(0.5) })) } : result;
  });
  await expect(verifyLibrary(f.run, f.manifest, f.ledger, f.cloud)).rejects.toThrow("readback differs");
  await expect(prepareLibraryActivation(f.run, f.manifest, f.benchmark, f.ledger)).rejects.toThrow("Passing");
});

it("checks precision against the frozen allowed set, not just whether a gold visual was returned", async () => {
  const f = await staged();
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  await verifyLibrary(f.run, f.manifest, f.ledger, f.cloud);
  const original = f.cloud.search.getMockImplementation()!;
  f.cloud.search.mockImplementation(async (method, suffix, body) => {
    const result = await original(method, suffix, body);
    if (!body?.debug || !body.search?.includes("check positive")) return result;
    return { value: f.records.map((record) => ({ ...record, "@search.documentDebugInfo": {
      vectors: { subscores: { vectors: [{ text_vector: { vectorSimilarity: 0.9 } }] } }
    } })) };
  });
  expect((await evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud)).fixed_checks_passed).toBe(false);
  await expect(prepareLibraryActivation(f.run, f.manifest, f.benchmark, f.ledger)).rejects.toThrow("Passing");
});

it("retains attempted-question receipts and refuses resuming an uncertain evaluation", async () => {
  const f = await staged();
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  await verifyLibrary(f.run, f.manifest, f.ledger, f.cloud);
  f.cloud.embeddings.mockRejectedValueOnce(new Error("Uncertain query"));
  await expect(evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud)).rejects.toThrow("Uncertain");
  expect(f.ledger.state.evaluation_attempts).toEqual([f.benchmark.questions[0].id]);
  await expect(evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud)).rejects.toThrow("cannot be repeated");
});

it("preserves the query response before rejecting incompatible similarity telemetry", async () => {
  const f = await staged();
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  await verifyLibrary(f.run, f.manifest, f.ledger, f.cloud);
  const original = f.cloud.search.getMockImplementation()!;
  const response = { value: [{ ...f.records[0], "@search.documentDebugInfo": {
    vectors: { subscores: { vectors: [{ text_vector: { vectorSimilarity: "invalid" } }] } }
  } }] };
  f.cloud.search.mockImplementation(async (method, suffix, body) => body?.debug ? response : original(method, suffix, body));
  await expect(evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud)).rejects.toThrow();
  expect(JSON.parse(readFileSync(join(f.run, "evaluation-response-0.json"), "utf8"))).toEqual({
    package_id: f.manifest.package_id, prompt_id: f.benchmark.questions[0].id, response
  });
  await expect(evaluateLibrary(f.run, f.manifest, f.benchmark, f.ledger, f.cloud)).rejects.toThrow("cannot be repeated");
});

it("cleans up only marked resources and verifies their absence using the shared ownership finalizer", async () => {
  const f = await staged();
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  expect(await cleanup(f.run, f.manifest, f.ledger, f.cloud)).toEqual({ index: "absent", container: "absent" });
  expect(f.ledger.state.phase).toBe("cleaned");
});

it("batches more than one hundred records without pilot limits and rechecks every persisted vector", async () => {
  const f = await staged(51);
  await publishLibrary(f.pkg, f.run, f.manifest, f.ledger, f.cloud);
  expect(f.cloud.embeddings).toHaveBeenCalledTimes(4);
  await verifyLibrary(f.run, f.manifest, f.ledger, f.cloud);
  expect(f.ledger.state.phase).toBe("verified");
  expect(f.cloud.search.mock.calls.filter(([, suffix, body]) => suffix === "/docs/search" && body?.filter)).toHaveLength(2);
});

it("permits ownership cleanup after local image corruption without weakening normal admission", async () => {
  const f = fixture();
  writeFileSync(join(f.pkg, "assets", f.assets[0].path), Buffer.alloc(f.assets[0].bytes));
  await expect(loadLibraryPackage(f.pkg)).rejects.toThrow("Asset hash");
  expect((await loadLibraryPackage(f.pkg, undefined, { verifyAssets: false })).package_id).toBe(f.packageId);
});

it("rejects incomplete per-book gold/control coverage before requesting vectors", async () => {
  const f = await staged();
  expect(() => measureLibrary(f.manifest, { ...f.benchmark, questions: f.benchmark.questions.slice(0, 4) }, { encode: () => [1] })).toThrow("Each active book");
  const reused = structuredClone(f.benchmark); reused.questions[4].question = reused.questions[0].question;
  expect(() => measureLibrary(f.manifest, reused, { encode: () => [1] })).toThrow("reuse calibration");
  expect(f.cloud.embeddings).not.toHaveBeenCalled();
});

function cliInputs(f: ReturnType<typeof fixture>) {
  const root = join(f.folder, "tokenizer");
  mkdirSync(join(root, "node_modules", "js-tiktoken"), { recursive: true });
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(join(root, "node_modules", "js-tiktoken", "index.js"), "exports.encodingForModel=()=>({encode:s=>Array.from(s)});");
  writeFileSync(join(f.folder, "benchmark.json"), JSON.stringify(f.benchmark));
  return ["--package", f.pkg, "--benchmark", join(f.folder, "benchmark.json"), "--tokenizer-root", root, "--run", f.run];
}
it("CLI publication refuses missing approval before constructing Azure clients", async () => {
  const f = fixture();
  const result = spawnSync(process.execPath, ["apps/api/scripts/book-visual-library.mjs", "publish", ...cliInputs(f)], {
    encoding: "utf8", timeout: 60000, env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH }
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("separate --approval");
}, 90000);

it("CLI refuses out-of-phase commands without cleaning up a prepared activation", async () => {
  const f = await staged(), args = cliInputs(f), approval = join(f.folder, "approval.json");
  writeFileSync(approval, JSON.stringify(f.approval));
  f.ledger.state.phase = "activation-prepared"; f.ledger.save();
  for (const command of ["publish", "verify", "evaluate"]) {
    const result = spawnSync(process.execPath, ["apps/api/scripts/book-visual-library.mjs", command, ...args, "--approval", approval], {
      encoding: "utf8", timeout: 60000, env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH }
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("out of phase");
    expect(JSON.parse(readFileSync(join(f.run, "run.json"), "utf8")).phase).toBe("activation-prepared");
  }
}, 190000);
