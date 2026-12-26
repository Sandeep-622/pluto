import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { Readable } from "node:stream";
import https from "node:https";
import { BlobServiceClient } from "@azure/storage-blob";
import { bookCatalog, indexedMetadata } from "@api/server/book-catalog";
import {
  digest, sha, limits, targets, loadPackage, measure, validateApproval, Ledger,
  publish, verify, cleanup, selectThreshold, evaluate, visualRelevanceMethod
} from "../apps/api/scripts/book-visual-pilot.mjs";
import { appEnvironment, guardedFetch, installNativeGuards } from "../apps/api/scripts/book-visual-pilot-guard.mjs";

const folders: string[] = [];
afterEach(() => { vi.unstubAllGlobals(); for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });
function fixture() {
  const folder = mkdtempSync(join(tmpdir(), "pluto-visual-pilot-"));
  folders.push(folder);
  const release = "a".repeat(64), id = "b".repeat(64);
  const bytes = Buffer.from([255, 216, 255, 1, 2, 255, 217]);
  const asset = { path: `${release}/${sha(bytes)}.jpg`, sha256: sha(bytes), bytes: bytes.length };
  mkdirSync(join(folder, "assets", release), { recursive: true });
  writeFileSync(join(folder, "assets", asset.path), bytes);
  const book = bookCatalog.find((item) => item.bookId === "khanna-dermatology-std")!;
  const record = {
    ...indexedMetadata(book), id, release_id: release, source_sha256: "c".repeat(64),
    title: "Synthetic fixture", edition: "unknown", physical_page: 1, record_type: "visual",
    review_status: "retrieval-approved", allowed_audience: "all_authenticated",
    kind: "figure", caption: "Synthetic caption", retrieval_text: "Synthetic caption",
    thumbnail_sha256: asset.sha256, display_sha256: asset.sha256,
    thumbnail_bytes: bytes.length, display_bytes: bytes.length
  };
  const review = { release_id: release, prose: [], rights: { all_authenticated: true, basis: "Synthetic" },
    visuals: [{ id, page: 1, caption: record.caption, kind: "figure", status: "retrieval-approved",
      record_sha256: "d".repeat(64), raw_caption_sha256: "e".repeat(64), caption_word_indices: [1], source_review_note: "Checked fixture" }] };
  const categories = [
    ["calibration", "positive"], ["calibration", "paraphrase"], ["calibration", "no-match"], ["calibration", "no-match"],
    ...Array.from({ length: 4 }, () => ["check", "positive"]), ...Array.from({ length: 4 }, () => ["check", "paraphrase"]),
    ["check", "no-match"], ["check", "no-match"]
  ];
  const questions = { prompts: categories.map(([split, kind], index) => ({
    id: `prompt-${index}`, split, kind, question: `Synthetic question ${index}`, expected_id: kind === "no-match" ? null : id
  })), app_question: "Show synthetic figure", app_expected_id: id };
  const schema: { name: string; fields: { name: string; dimensions?: number; retrievable?: boolean; vectorSearchProfile?: string }[];
    vectorSearch: { algorithms: object[]; profiles: object[] } } = {
    name: "pluto-book-supplements-khanna-test-1234abcd",
    fields: [...Object.keys(record).map((name) => ({ name })),
      { name: "text_vector", dimensions: 1536, retrievable: false, vectorSearchProfile: "cosine-profile" }],
    vectorSearch: {
      algorithms: [{ name: "cosine-hnsw", kind: "hnsw", hnswParameters: { metric: "cosine" } }],
      profiles: [{ name: "cosine-profile", algorithm: "cosine-hnsw" }]
    }
  };
  const provisioning = structuredClone(schema);
  provisioning.fields.find((field) => field.name === "text_vector")!.retrievable = true;
  const text = `${record.title}\nPhysical PDF page 1\n${record.retrieval_text}`;
  const bound = {
    schema_version: 1, book_id: book.bookId, release_id: release, source_sha256: record.source_sha256,
    index_name: schema.name, container: "pluto-book-assets-khanna-test-1234abcd",
    review_sha256: digest(review), documents: [record], embedding_inputs: [{ id, text, sha256: sha(text) }],
    dimensions: 1536, embedding_model: "text-embedding-3-small", assets: [asset],
    selected_pages: [1], questions, schema, provisioning_schema: provisioning,
    network_requests: 0, deployment_ready: false
  };
  const manifest = { ...bound, package_id: digest(bound) };
  writeFileSync(join(folder, "manifest.json"), JSON.stringify(manifest));
  writeFileSync(join(folder, "source-review.json"), JSON.stringify(review));
  const measurements = measure(manifest, { encode: (input: string) => Array.from(input) });
  const approval = {
    approved: true, package_id: manifest.package_id, measurements_sha256: digest(measurements),
    expires_at: "2099-01-01T00:00:00Z", budget_inr: 100, limits, targets, price_basis: "Synthetic test rates",
    rates: { embedding_million_inr: 2, search_cu_hour_inr: 1, search_gb_month_inr: 1, blob_read_inr: 0.001,
      blob_write_inr: 0.001, storage_retention_inr: 0.01, chat_input_million_inr: 1, chat_output_million_inr: 1,
      other_cost_allowance_inr: 1 }
  };
  const ledger = new Ledger(folder, manifest, measurements, approval);
  const vector = Array.from({ length: 1536 }, () => 0.012345);
  let ownedSchema: object | undefined;
  let containerExists = false;
  const cloud = {
    nativeContract: vi.fn(async () => {}),
    marker: () => `khanna-pilot:${manifest.package_id}:${ledger.state.ownership_token}`,
    search: vi.fn(async (method: string, suffix = "", body?: { value?: object[] }) => {
      if (suffix === "/docs/index") return { value: [{ key: id, status: true }] };
      if (suffix === "/docs/search") return { "@odata.count": 1, value: [{ ...record, text_vector: vector.map(Math.fround), "@search.score": 1 }] };
      if (method === "PUT") { ownedSchema = body; return body; }
      if (method === "DELETE") { ownedSchema = undefined; return {}; }
      return ownedSchema;
    }),
    blob: vi.fn(async (_kind: string, operation: () => Promise<unknown>) => operation()),
    embeddings: vi.fn(async () => [vector]),
    container: {
      exists: vi.fn(async () => containerExists),
      create: vi.fn(async () => { containerExists = true; }),
      delete: vi.fn(async () => { containerExists = false; }),
      getAccessPolicy: vi.fn(async () => ({})),
      getProperties: vi.fn(async () => ({ metadata: { pilot_package: manifest.package_id, pilot_run: ledger.state.ownership_token }, etag: "fixture-etag" })),
      getBlockBlobClient: vi.fn(() => ({ uploadData: vi.fn(async () => ({})) })),
      getBlobClient: vi.fn(() => ({ download: vi.fn(async () => ({ contentLength: bytes.length, readableStreamBody: Readable.from([bytes]) })) }))
    }
  };
  return { folder, manifest, asset, bytes, ledger, cloud, approval, measurements, record, vector };
}
function stagedEnvironment(f: ReturnType<typeof fixture>) {
  return {
    ENABLE_BOOK_VISUALS: "true", ENABLE_BOOK_OCR_EVIDENCE: "false", ENABLE_WEB_SEARCH: "false",
    BOOK_SUPPLEMENT_INDEX: f.manifest.index_name, BOOK_ASSET_CONTAINER: f.manifest.container,
    BOOK_SUPPLEMENT_RELEASE: f.manifest.release_id, BOOK_SUPPLEMENT_SOURCE_SHA256: f.manifest.source_sha256,
    BOOK_SUPPLEMENT_BOOK_ID: f.manifest.book_id, BOOK_VISUAL_MIN_COSINE_SIMILARITY: "0.55",
    AZURE_SEARCH_ENDPOINT: targets.search_endpoint, AZURE_OPENAI_ENDPOINT: targets.openai_endpoint,
    AZURE_OPENAI_CHAT_DEPLOYMENT: targets.chat_deployment, AZURE_OPENAI_EMBEDDING_DEPLOYMENT: targets.embedding_deployment,
    AZURE_SEARCH_INDEX: targets.native_index,
    BOOK_ASSET_CONNECTION_STRING: `DefaultEndpointsProtocol=https;AccountName=plutostorageaccount0;AccountKey=${Buffer.alloc(32).toString("base64")};EndpointSuffix=core.windows.net`,
    AzureWebJobsStorage: "UseDevelopmentStorage=true"
  };
}
describe("bounded private book pilot", () => {
  it("validates the actual runtime contract and measures inputs without network", async () => {
    const f = fixture();
    const network = vi.fn(() => { throw new Error("Network forbidden"); });
    vi.stubGlobal("fetch", network);
    expect(await loadPackage(f.folder)).toEqual(f.manifest);
    expect(f.measurements.network_requests).toBe(0);
    expect(f.measurements.document_tokens).toBeGreaterThan(0);
    expect(network).not.toHaveBeenCalled();
    const changed = { ...f.manifest, container: "pluto-chat-blobs" };
    writeFileSync(join(f.folder, "manifest.json"), JSON.stringify(changed));
    await expect(loadPackage(f.folder)).rejects.toThrow("Package identity");
  });
  it("rejects altered assets and approval identities before any cloud request", async () => {
    const f = fixture();
    writeFileSync(join(f.folder, "assets", f.asset.path), Buffer.alloc(f.bytes.length));
    await expect(loadPackage(f.folder)).rejects.toThrow("Asset hash");
    expect(await loadPackage(f.folder, { verifyAssets: false })).toEqual(f.manifest);
    expect(() => validateApproval({ ...f.approval, budget_inr: 0.00001 }, f.manifest, f.measurements)).toThrow("exceeds");
    expect(() => validateApproval({ ...f.approval, targets: {} }, f.manifest, f.measurements)).toThrow("mismatched");
    expect(() => validateApproval({ ...f.approval, expires_at: "2000-01-01" }, f.manifest, f.measurements)).toThrow("expired");
    const oldMeasurements = { ...f.measurements };
    delete oldMeasurements.visual_relevance_method;
    expect(() => validateApproval({ ...f.approval, measurements_sha256: digest(oldMeasurements) },
      f.manifest, oldMeasurements)).toThrow("mismatched");
    expect(f.cloud.search).not.toHaveBeenCalled();
  });
  it("refuses a package whose bound vector algorithm is not cosine", async () => {
    const f = fixture();
    const manifest = structuredClone(f.manifest);
    manifest.schema.vectorSearch.algorithms = [
      { name: "cosine-hnsw", kind: "hnsw", hnswParameters: { metric: "euclidean" } }
    ];
    manifest.package_id = digest(Object.fromEntries(Object.entries(manifest).filter(([key]) => key !== "package_id")));
    writeFileSync(join(f.folder, "manifest.json"), JSON.stringify(manifest));
    await expect(loadPackage(f.folder)).rejects.toThrow("cosine index metric");
    expect(f.cloud.search).not.toHaveBeenCalled();
  });
  it("reserves failed attempts persistently and leaves a separate cleanup allowance", async () => {
    const f = fixture();
    await expect(f.ledger.request("embedding", { inputs: 20, tokens: 1 }, async () => { throw new Error("Uncertain"); })).rejects.toThrow("Uncertain");
    expect(() => f.ledger.reserve("embedding", { inputs: 1, tokens: 1 })).toThrow("limit");
    const saved = JSON.parse(readFileSync(join(f.folder, "run.json"), "utf8"));
    expect(saved.operations[0].status).toBe("uncertain");
    for (let count = 0; count < limits.search_read; count++) f.ledger.reserve("search_read");
    expect(() => f.ledger.reserve("search_read")).toThrow("exhausted");
    expect(() => f.ledger.reserve("cleanup_search")).not.toThrow();
  });
  it("refuses name collisions without writes and refuses a second publication", async () => {
    const f = fixture();
    f.cloud.search.mockResolvedValueOnce({ description: "not ours" });
    await expect(publish(f.folder, f.manifest, f.ledger, f.cloud)).rejects.toThrow("already exists");
    expect(f.cloud.container.create).not.toHaveBeenCalled();
    expect(f.cloud.embeddings).not.toHaveBeenCalled();
    f.ledger.state.phase = "creating";
    await expect(publish(f.folder, f.manifest, f.ledger, f.cloud)).rejects.toThrow("cannot be repeated");
  });
  it("rejects partial indexing and retains an uncertain phase for cleanup", async () => {
    const f = fixture();
    f.cloud.search.mockImplementation(async (method, suffix = "", body) => {
      if (suffix === "/docs/index") return { value: [{ key: f.record.id, status: false }] };
      return method === "PUT" ? body : undefined;
    });
    await expect(publish(f.folder, f.manifest, f.ledger, f.cloud)).rejects.toThrow("partial");
    expect(f.ledger.state.phase).toBe("creating");
    expect(f.cloud.embeddings).toHaveBeenCalledTimes(1);
    await expect(publish(f.folder, f.manifest, f.ledger, f.cloud)).rejects.toThrow("cannot be repeated");
  });
  it("reconciles all bytes and vectors before removing vector read access", async () => {
    const f = fixture();
    await publish(f.folder, f.manifest, f.ledger, f.cloud);
    await verify(f.folder, f.manifest, f.ledger, f.cloud);
    expect(f.ledger.state.phase).toBe("verified");
    const puts = f.cloud.search.mock.calls.filter(([method]) => method === "PUT");
    expect(puts).toHaveLength(2);
    const final = puts[1][2] as typeof f.manifest.schema;
    expect(final.fields.find((field) => field.name === "text_vector")?.retrievable).toBe(false);
    const result = await cleanup(f.folder, f.manifest, f.ledger, f.cloud);
    expect(result).toEqual({ index: "absent", container: "absent" });
  });
  it("preserves ownership-scoped cleanup for a ledger without the new relevance method", async () => {
    const f = fixture();
    await publish(f.folder, f.manifest, f.ledger, f.cloud);
    delete f.ledger.state.visual_relevance_method;
    f.ledger.state.threshold = 0.025;
    f.ledger.save();
    expect(await cleanup(f.folder, f.manifest, f.ledger, f.cloud)).toEqual({ index: "absent", container: "absent" });
    expect(f.ledger.state.phase).toBe("cleaned");
  });
  it("stops on vector mismatch and never relaxes asset ownership for cleanup", async () => {
    const f = fixture();
    await publish(f.folder, f.manifest, f.ledger, f.cloud);
    f.cloud.search.mockImplementation(async (method, suffix = "") => {
      if (suffix === "/docs/search") return { "@odata.count": 1, value: [{ ...f.record, text_vector: Array(1536).fill(0) }] };
      if (method === "GET") return { ...f.manifest.provisioning_schema, description: f.cloud.marker() };
      return undefined;
    });
    await expect(verify(f.folder, f.manifest, f.ledger, f.cloud)).rejects.toThrow("vector readback");
    f.cloud.search.mockResolvedValue({ description: "someone else's index" });
    f.cloud.container.getProperties.mockResolvedValue({ metadata: { pilot_package: "someone else", pilot_run: "not this run" }, etag: "other" });
    await expect(cleanup(f.folder, f.manifest, f.ledger, f.cloud)).rejects.toThrow("cleanup incomplete");
    expect(f.cloud.container.delete).not.toHaveBeenCalled();
    expect(f.cloud.search.mock.calls.some(([method]) => method === "DELETE")).toBe(false);
  });
  it("rejects changed uploaded bytes before locking the final schema", async () => {
      const f = fixture();
      await publish(f.folder, f.manifest, f.ledger, f.cloud);
      f.cloud.container.getBlobClient.mockReturnValue({
        download: vi.fn(async () => ({ contentLength: f.bytes.length, readableStreamBody: Readable.from([Buffer.alloc(f.bytes.length)]) }))
      });
      await expect(verify(f.folder, f.manifest, f.ledger, f.cloud)).rejects.toThrow("asset readback");
      expect(f.cloud.search.mock.calls.filter(([method]) => method === "PUT")).toHaveLength(1);
    });
    it("blocks planner SDK retries before a second paid send, even after an uncertain HTTP response", async () => {
      const f = fixture();
      f.ledger.state.phase = "app-ready";
      const delegate = vi.fn<typeof fetch>(async () => Response.json({ error: "Synthetic upstream failure" }, { status: 500 }));
      const guard = guardedFetch(f.ledger, f.manifest, { encode: (text) => Array.from(Buffer.from(text)) }, delegate);
      const send = () => guard.fetch(`${targets.openai_endpoint}openai/v1/responses`, {
        method: "POST", body: JSON.stringify({
          model: targets.chat_deployment, store: false, max_output_tokens: 2400,
          text: { format: { name: "medical_retrieval_plan" } },
          input: JSON.stringify({ currentQuestion: f.manifest.questions.app_question, recentConversation: [] })
        })
      });
      expect((await send()).status).toBe(500);
      await expect(send()).rejects.toThrow("retry");
      await guard.drain();
      expect(delegate).toHaveBeenCalledTimes(1);
      expect(f.ledger.state.operations.filter((entry) => entry.kind === "chat_requests")).toHaveLength(1);
    });
    it("caps native vectorization to one Search send and blocks unapproved write/model targets", async () => {
      const f = fixture();
      f.ledger.state.phase = "app-ready";
      const delegate = vi.fn<typeof fetch>(async () => Response.json({ value: [] }, { headers: { "x-ms-azs-compute-units-consumed": "0.01" } }));
      const guard = guardedFetch(f.ledger, f.manifest, { encode: (text) => Array.from(Buffer.from(text)) }, delegate);
      const send = () => guard.fetch(`${targets.search_endpoint}indexes/${targets.native_index}/docs/search`, {
        method: "POST", body: JSON.stringify({ search: "synthetic", top: 50, vectorQueries: [{ kind: "text", text: "synthetic" }] })
      });
      await send();
      await expect(send()).rejects.toThrow("native_search operation limit");
      await expect(guard.fetch("https://unapproved.openai.azure.com/openai/v1/responses", {
        method: "POST", body: "{}"
      })).rejects.toThrow("not approved");
      await expect(guard.fetch(`${targets.search_endpoint}indexes/native`, { method: "DELETE" })).rejects.toThrow("POSTs");
      expect(delegate).toHaveBeenCalledTimes(1);
      expect(f.ledger.state.observed_search_cu_hours).toBe(0.01);
    });
  it("freezes calibration before ten checks and does not permit fixed-check retries", async () => {
    const f = fixture();
    f.ledger.state.phase = "verified";
    let queries = 0;
    f.cloud.search.mockImplementation(async (_method, _suffix, body) => {
      expect(body).toMatchObject({ debug: "vector", vectorQueries: [{ kind: "vector", fields: "text_vector", k: 12 }] });
      if (queries === 4) expect(f.ledger.state.min_cosine_similarity).toBe(0.55);
      const noMatch = [2, 3, 12, 13].includes(queries++);
      return { value: [{ ...f.record, "@search.score": 0.033333335,
        "@search.documentDebugInfo": {
          vectors: { subscores: { vectors: [{ text_vector: { searchScore: 0.8, vectorSimilarity: noMatch ? 0.2 : 0.9 } }] } }
        } }] };
    });
    const result = await evaluate(f.folder, f.manifest, f.ledger, f.cloud);
    expect(result.fixed_checks_passed).toBe(true);
    expect(result.min_cosine_similarity).toBe(0.55);
    expect(result.visual_relevance_method).toBe(visualRelevanceMethod);
    expect(f.cloud.embeddings).toHaveBeenCalledTimes(14);
    expect(result.rows.filter((row) => row.split === "check")).toHaveLength(10);
    await expect(evaluate(f.folder, f.manifest, f.ledger, f.cloud)).rejects.toThrow("Verified publication");
    expect(() => selectThreshold([
      { expected_id: f.record.id, records: [{ id: f.record.id, cosine_similarity: 0.6 }] },
      { expected_id: f.record.id, records: [{ id: f.record.id, cosine_similarity: 0.7 }] },
      { expected_id: null, records: [{ id: f.record.id, cosine_similarity: 0.8 }] }
    ])).toThrow("cannot separate");
    expect(() => selectThreshold([
      { expected_id: f.record.id, records: [{ id: f.record.id, "@search.score": 0.01 }] },
      { expected_id: f.record.id, records: [{ id: f.record.id, "@search.score": 0.02 }] },
      { expected_id: null, records: [] }
    ])).toThrow("cosine similarity missing");
  });
  it("refuses legacy calibration and closed runs before sending requests", async () => {
    const f = fixture();
    f.ledger.state.phase = "verified";
    delete f.ledger.state.visual_relevance_method;
    await expect(evaluate(f.folder, f.manifest, f.ledger, f.cloud)).rejects.toThrow("new cosine relevance run");
    f.ledger.state.phase = "cleaned";
    await expect(evaluate(f.folder, f.manifest, f.ledger, f.cloud)).rejects.toThrow("Verified publication");
    expect(f.cloud.embeddings).not.toHaveBeenCalled();
    expect(f.cloud.search).not.toHaveBeenCalled();
  });
  it("blocks supplemental searches without the same-request cosine debug contract", async () => {
    const f = fixture();
    f.ledger.state.phase = "app-ready";
    const delegate = vi.fn<typeof fetch>(async () => Response.json({ value: [] }));
    const guard = guardedFetch(f.ledger, f.manifest, { encode: (text) => Array.from(Buffer.from(text)) }, delegate);
    const body = { search: "synthetic", top: 12, vectorQueries: [{ kind: "vector", fields: "text_vector", vector: f.vector, k: 12 }] };
    const send = (payload: object) => guard.fetch(`${targets.search_endpoint}indexes/${f.manifest.index_name}/docs/search`, {
      method: "POST", body: JSON.stringify(payload)
    });
    await expect(send(body)).rejects.toThrow("cosine debug signal");
    expect(delegate).not.toHaveBeenCalled();
    await send({ ...body, debug: "vector" });
    expect(delegate).toHaveBeenCalledTimes(1);
  });
  it("intercepts the real Blob SDK native transport before an unapproved network send", async () => {
    const f = fixture();
    const network = vi.spyOn(https, "request").mockImplementation(() => { throw new Error("Network must not run"); });
    const restore = installNativeGuards(f.ledger, f.manifest);
    try {
      const service = BlobServiceClient.fromConnectionString(
        `DefaultEndpointsProtocol=https;AccountName=unapproved;AccountKey=${Buffer.alloc(32).toString("base64")};EndpointSuffix=core.windows.net`,
        { retryOptions: { maxTries: 1 } }
      );
      await expect(service.getContainerClient(f.manifest.container).getBlockBlobClient(f.asset.path)
        .download(0, undefined, { maxRetryRequests: 0 })).rejects.toThrow("unapproved native HTTP request");
      expect(network).not.toHaveBeenCalled();
    } finally { restore(); network.mockRestore(); }
  });
  it("accepts local emulator connections but rejects cloud history and changed staging bindings", () => {
    const f = fixture();
    const env = stagedEnvironment(f);
    const connection = env.BOOK_ASSET_CONNECTION_STRING;
    const state = { ...f.ledger.state, phase: "app-ready", native_schema_sha256: "f".repeat(64), min_cosine_similarity: 0.55 };
    expect(() => appEnvironment(f.manifest, state, env)).not.toThrow();
    const local = `DefaultEndpointsProtocol=http;AccountName=plutolocal;AccountKey=${Buffer.alloc(32).toString("base64")};BlobEndpoint=http://127.0.0.1:10010/plutolocal`;
    expect(() => appEnvironment(f.manifest, state, { ...env, AzureWebJobsStorage: local })).not.toThrow();
    expect(() => appEnvironment(f.manifest, state, { ...env, AzureWebJobsStorage: connection })).toThrow("local emulator");
    expect(() => appEnvironment(f.manifest, state, { ...env, ANALYTICS_STORAGE_CONNECTION_STRING: connection })).toThrow("local emulator");
    expect(() => appEnvironment(f.manifest, state, { ...env, BOOK_SUPPLEMENT_INDEX: targets.native_index })).toThrow("binding differs");
    expect(() => appEnvironment(f.manifest, state, { ...env, BOOK_VISUAL_MIN_SCORE: "0.025" })).toThrow("binding differs");
    expect(() => appEnvironment(f.manifest, state, { ...env, BOOK_VISUAL_MIN_COSINE_SIMILARITY: "" })).toThrow("binding differs");
    expect(() => appEnvironment(f.manifest, { ...state, visual_relevance_method: undefined }, env)).toThrow("cosine relevance");
  });
  it("persists readiness only after the actual preload installs both transports and refuses a restart", () => {
    const f = fixture();
    Object.assign(f.ledger.state, {
      phase: "app-ready", native_schema_sha256: "f".repeat(64), min_cosine_similarity: 0.55
    });
    f.ledger.save();
    const codec = join(f.folder, "node_modules", "js-tiktoken");
    mkdirSync(codec, { recursive: true });
    writeFileSync(join(codec, "package.json"), JSON.stringify({ main: "index.cjs" }));
    writeFileSync(join(codec, "index.cjs"), "exports.encodingForModel = () => ({ encode: (text) => Array.from(text) });");
    writeFileSync(join(f.folder, "approval.json"), JSON.stringify(f.approval));
    const inherited = Object.fromEntries(["PATH", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE"]
      .filter((key) => process.env[key]).map((key) => [key, process.env[key]]));
    const env = {
      ...inherited, ...stagedEnvironment(f), BOOK_PILOT_PACKAGE: f.folder,
      BOOK_PILOT_TOKENIZER_ROOT: f.folder, BOOK_PILOT_APPROVAL: join(f.folder, "approval.json")
    };
    const run = (childEnv = env) => spawnSync(process.execPath, [
      "--import", new URL("../apps/api/scripts/book-visual-pilot-guard.mjs", import.meta.url).href,
      "--input-type=module", "--eval", `
        import assert from "node:assert/strict";
        import https from "node:https";
        await assert.rejects(fetch("https://offline.invalid/"), /approved model\\/search POSTs/);
        assert.throws(() => https.request("https://offline.invalid/"), /unapproved native HTTP/);
      `
    ], { env: childEnv, encoding: "utf8", timeout: 60000 });
    const invalid = run({ ...env, BOOK_VISUAL_MIN_COSINE_SIMILARITY: "0.8" });
    expect(invalid.error).toBeUndefined();
    expect(invalid.status).not.toBe(0);
    expect(invalid.stderr).toContain("staged application binding differs");
    expect(JSON.parse(readFileSync(f.ledger.path, "utf8")).app_guard).toBeUndefined();
    const result = run();
    expect(result.error).toBeUndefined();
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const saved = JSON.parse(readFileSync(f.ledger.path, "utf8"));
    expect(saved.app_guard).toEqual({
      worker_pid: expect.any(Number), package_id: f.manifest.package_id,
      visual_relevance_method: visualRelevanceMethod, min_cosine_similarity: 0.55,
      ready_at: expect.any(String)
    });
    expect(saved.operations).toEqual([]);
    const repeated = run();
    expect(repeated.status).not.toBe(0);
    expect(repeated.stderr).toContain("guard startup already recorded");
    expect(JSON.parse(readFileSync(f.ledger.path, "utf8")).app_guard).toEqual(saved.app_guard);
  }, 190000);
});
