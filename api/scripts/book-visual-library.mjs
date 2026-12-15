import { existsSync, readFileSync, writeFileSync, statSync, mkdirSync, openSync, closeSync, unlinkSync, renameSync } from "node:fs";
import { resolve, join, dirname, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { AzurePilot, Ledger, boundedAsset, canonical, digest, sha, tokenizer, runtimeContracts, targets,
  visualRelevanceMethod, cleanup as cleanupOwnedResources } from "./book-visual-pilot.mjs";

const hash = /^[a-f0-9]{64}$/;
const batchSize = 32;
const captionMethod = "caption-relevance-v2";
const relevanceInputBytes = 131072, relevanceOutputTokens = 2400;
const check = (condition, message) => { if (!condition) throw new Error(message); };
const sum = (items, select) => items.reduce((total, item) => total + select(item), 0);
const chunks = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, n) => items.slice(n * size, (n + 1) * size));
function privateFolder(folder) {
  let current = resolve(folder);
  while (true) {
    check(!existsSync(join(current, ".git")), "Library data must be outside Git");
    const parent = dirname(current);
    if (parent === current) return;
    current = parent;
  }
}
function readJson(path, maximum = 268435456) {
  check(statSync(path).size <= maximum, "Library JSON exceeds its bound");
  return JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
}
function save(path, value) {
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${canonical(value)}\n`, { flag: "wx" });
  try { renameSync(temporary, path); } finally { if (existsSync(temporary)) unlinkSync(temporary); }
}
function expectedFields(actual, expected) {
  return actual && Object.entries(expected).every(([key, value]) => canonical(actual[key]) === canonical(value));
}
function finalSchemaMatches(actual, expected) {
  return actual?.fields?.length === expected.fields.length
    && expected.fields.every((field) => expectedFields(actual.fields.find((item) => item.name === field.name), field))
    && ["profiles", "algorithms"].every((key) => actual.vectorSearch?.[key]?.length === expected.vectorSearch[key].length
      && expected.vectorSearch[key].every((item) => {
        const observed = actual.vectorSearch[key].find((entry) => entry.name === item.name);
        const { hnswParameters, ...identity } = item;
        return expectedFields(observed, identity)
          && (hnswParameters === undefined || expectedFields(observed?.hnswParameters, hnswParameters));
      }));
}

export async function loadLibraryPackage(folder, container, { verifyAssets = true } = {}) {
  privateFolder(folder);
  const registry = readJson(join(folder, "active-releases.json"));
  const schema = readJson(join(folder, "search-schema.json"));
  const inputs = readJson(join(folder, "embedding-inputs.json"));
  const assets = readJson(join(folder, "asset-manifest.json"));
  const handoff = readJson(join(folder, "deployment-handoff.json"));
  const documentFile = join(folder, "search-documents.jsonl");
  check(statSync(documentFile).size <= 268435456, "Library documents exceed their bound");
  const records = readFileSync(documentFile, "utf8").trim().split(/\r?\n/).map((line) => JSON.parse(line));
  const { bookReleaseRegistrySchema, supplementSchema, bookCatalog, indexedMetadata } = await runtimeContracts();
  bookReleaseRegistrySchema.parse(registry);
  check(Object.values(registry.books).every((release) => release.min_cosine_similarity === undefined), "Do not modify the packaged registry with activation cutoffs");
  const identity = digest({ registry, records, embedding_inputs: inputs, search_schema: schema });
  check(handoff.package_id === identity && handoff.schema_version === 1 && handoff.deployment_ready === false
    && handoff.network_requests === 0 && handoff.embedding_model === "text-embedding-3-small"
    && handoff.vector_dimensions === 1536 && handoff.search_index === schema.name, "Library package identity or model mismatch");
  check(records.length > 0 && records.length <= 100000 && records.length === handoff.visual_records
    && new Set(records.map((record) => record.id)).size === records.length
    && canonical(records.map((record) => record.id)) === canonical(records.map((record) => record.id).sort()), "Duplicate, unordered or unbounded records");
  check(Array.isArray(inputs) && inputs.length === records.length && Array.isArray(assets), "Library input/asset set mismatch");
  const fieldNames = schema.fields?.map((field) => field.name);
  check(Array.isArray(fieldNames) && new Set(fieldNames).size === fieldNames.length
    && schema.fields.find((field) => field.name === "id")?.key === true
    && schema.fields.find((field) => field.name === "id")?.filterable === true, "Invalid Search key contract");
  for (const name of ["release_id", "source_sha256", "book_id", "review_status", "record_type", "allowed_audience", "population_scope", "metadata_version", "metadata_status"]) {
    check(schema.fields.some((field) => field.name === name && field.type === "Edm.String" && field.filterable === true), "Missing Search eligibility contract");
  }
  const vector = schema.fields.find((field) => field.name === "text_vector");
  const profile = schema.vectorSearch?.profiles?.find((item) => item.name === vector?.vectorSearchProfile);
  const algorithm = schema.vectorSearch?.algorithms?.find((item) => item.name === profile?.algorithm);
  check(vector?.type === "Collection(Edm.Single)" && vector.searchable === true && vector.dimensions === 1536
    && vector.retrievable === false && algorithm?.kind === "hnsw" && algorithm.hnswParameters?.metric === "cosine"
    && !schema.vectorSearch.vectorizers?.length, "Unsupported supplemental vector contract");
  const expectedAssets = new Map(), reviews = new Map();
  for (const [bookId, release] of Object.entries(registry.books)) {
    const review = readJson(join(folder, "reviews", `${bookId}.json`));
    check(digest(review) === release.review_sha256 && review.release_id === release.release_id
      && review.rights?.all_authenticated === true && typeof review.rights.basis === "string" && review.rights.basis.trim()
      && Array.isArray(review.prose) && !review.prose.length && Array.isArray(review.pages) && Array.isArray(review.visuals)
      && records.filter((record) => record.book_id === bookId).length === release.record_count, "Library source-review binding mismatch");
    check(new Set(review.visuals.map((item) => item.id)).size === review.visuals.length
      && review.visuals.filter((item) => item.status === "retrieval-approved").length === release.record_count, "Unexpected source-review dispositions");
    reviews.set(bookId, review);
  }
  for (const [index, raw] of records.entries()) {
    const record = supplementSchema.parse(raw), release = registry.books[record.book_id], review = reviews.get(record.book_id);
    const book = bookCatalog.find((item) => item.bookId === record.book_id), input = inputs[index];
    check(book && release && record.record_type === "visual" && record.review_status === "retrieval-approved"
      && record.release_id === release.release_id && record.source_sha256 === release.source_sha256
      && record.kind && record.caption && expectedFields(record, indexedMetadata(book))
      && Object.keys(raw).every((key) => fieldNames.includes(key) && !["text_vector", "chunk"].includes(key)), "Unapproved or noncanonical library visual");
    check(review.pages.some((page) => page.page === record.physical_page && page.disposition === "reviewed" && hash.test(page.preview_sha256))
      && review.visuals.some((item) => item.id === record.id && item.status === "retrieval-approved" && item.caption === record.caption
        && item.kind === record.kind && hash.test(item.record_sha256) && hash.test(item.raw_caption_sha256)
        && Array.isArray(item.caption_word_indices) && item.caption_word_indices.length > 0 && item.source_review_note), "Missing reviewed source/caption witnesses");
    check(input?.id === record.id && typeof input.text === "string" && sha(input.text) === input.sha256
      && typeof raw.retrieval_text === "string" && raw.retrieval_text.length > 0 && raw.retrieval_text.length <= 10000
      && input.text === `${record.title}\nPhysical PDF page ${record.physical_page}\n${raw.retrieval_text}`, "Library embedding input mismatch");
    for (const variant of ["thumbnail", "display"]) {
      const path = `${record.release_id}/${record[`${variant}_sha256`]}.jpg`, size = record[`${variant}_bytes`];
      check(hash.test(record[`${variant}_sha256`]) && Number.isSafeInteger(size) && size > 0 && size <= 8388608, "Missing bounded visual variant");
      check(!expectedAssets.has(path) || expectedAssets.get(path) === size, "Conflicting shared asset");
      expectedAssets.set(path, size);
    }
  }
  check(assets.length === expectedAssets.size && new Set(assets.map((asset) => asset.path)).size === assets.length
    && handoff.unique_assets === assets.length && handoff.unique_asset_bytes === sum(assets, (asset) => asset.bytes), "Unexpected library asset manifest");
  for (const asset of assets) {
    check(expectedAssets.get(asset.path) === asset.bytes, "Unreferenced library asset");
    if (verifyAssets) boundedAsset(folder, asset);
  }
  const provisioning = structuredClone(schema);
  provisioning.fields.find((field) => field.name === "text_vector").retrievable = true;
  return { package_id: identity, registry, documents: records, embedding_inputs: inputs, assets,
    schema, provisioning_schema: provisioning, index_name: schema.name,
    container: container ?? `pluto-book-assets-library-${identity.slice(0, 12)}`, embedding_model: "text-embedding-3-small" };
}

export function validateBenchmark(benchmark, manifest) {
  check(benchmark?.schema_version === 1 && benchmark.package_id === manifest.package_id
    && Array.isArray(benchmark.questions) && benchmark.questions.length > 0 && benchmark.questions.length <= 2000
    && new Set(benchmark.questions.map((prompt) => prompt.id)).size === benchmark.questions.length, "Invalid frozen library benchmark");
  const ids = new Set(manifest.documents.map((record) => record.id));
  for (const prompt of benchmark.questions) {
    check(typeof prompt.id === "string" && /^[a-z0-9-]{1,100}$/.test(prompt.id)
      && Object.hasOwn(manifest.registry.books, prompt.book_id) && ["calibration", "check"].includes(prompt.split)
      && typeof prompt.question === "string" && prompt.question.trim() && prompt.question.length <= 1000
      && typeof prompt.source_review_note === "string" && prompt.source_review_note.trim()
      && Array.isArray(prompt.expected_ids) && prompt.expected_ids.length <= 3 && Array.isArray(prompt.allowed_ids) && prompt.allowed_ids.length <= 12
      && new Set(prompt.allowed_ids).size === prompt.allowed_ids.length && new Set(prompt.expected_ids).size === prompt.expected_ids.length
      && prompt.allowed_ids.every((id) => ids.has(id)) && prompt.expected_ids.every((id) => prompt.allowed_ids.includes(id))
      && (prompt.expected_ids.length > 0 || prompt.allowed_ids.length === 0), "Invalid source-reviewed benchmark rubric");
    if (prompt.expected_ids.length) check(prompt.expected_ids.some((id) => manifest.documents.some((record) => record.id === id && record.book_id === prompt.book_id)), "Gold visual is outside the adjudicated book");
  }
  for (const id of Object.keys(manifest.registry.books)) {
    for (const split of ["calibration", "check"]) {
      const prompts = benchmark.questions.filter((prompt) => prompt.book_id === id && prompt.split === split);
      check(prompts.filter((prompt) => prompt.expected_ids.length).length >= 2 && prompts.filter((prompt) => !prompt.expected_ids.length).length >= 2,
        "Each active book needs separate positive and no-match calibration/check prompts");
    }
  }
  check(new Set(benchmark.questions.map((prompt) => prompt.question.trim().toLowerCase())).size === benchmark.questions.length, "Do not reuse calibration questions as checks");
}

export function measureLibrary(manifest, benchmark, codec, method = visualRelevanceMethod) {
  validateBenchmark(benchmark, manifest);
  check([visualRelevanceMethod, captionMethod].includes(method), "Unknown visual relevance method");
  check(/^pluto-book-supplements-library-[a-z0-9]{8,24}$/.test(manifest.index_name)
    && /^pluto-book-assets-library-[a-z0-9]{8,24}$/.test(manifest.container)
    && manifest.index_name !== targets.native_index, "Use new uniquely named library resources");
  const documents = manifest.embedding_inputs.map((input) => ({ id: input.id, sha256: input.sha256, tokens: codec.encode(input.text).length }));
  const queries = benchmark.questions.map((prompt) => ({ id: prompt.id, tokens: codec.encode(`${prompt.question}\n${prompt.question}`).length }));
  check([...documents, ...queries].every((input) => input.tokens > 0 && input.tokens <= 8191), "Embedding input token limit exceeded");
  return {
    schema_version: 1, package_id: manifest.package_id, benchmark_sha256: digest(benchmark), visual_relevance_method: method,
    ...(method === captionMethod ? { relevance_model: targets.chat_deployment, relevance_input_token_measurement: "unmeasured-model-specific;byte-bound-only" } : {}),
    index_name: manifest.index_name, container: manifest.container, targets,
    document_tokens: sum(documents, (input) => input.tokens), query_tokens: sum(queries, (input) => input.tokens),
    documents, queries, unique_asset_bytes: sum(manifest.assets, (asset) => asset.bytes),
    operation_limits: {
      embedding_inputs: documents.length + queries.length, embedding_tokens: sum([...documents, ...queries], (input) => input.tokens),
      embedding_requests: Math.ceil(documents.length / batchSize) + queries.length,
      search_read: 7 + 4 * Math.ceil(documents.length / 100) + queries.length,
      search_write: 2 + Math.ceil(documents.length / batchSize),
      blob_read: 4 + manifest.assets.length, blob_write: 1 + manifest.assets.length, cleanup_search: 8, cleanup_blob: 8,
      ...(method === captionMethod ? { relevance_requests: queries.length,
        relevance_input_bytes: queries.length * relevanceInputBytes, relevance_output_tokens: queries.length * relevanceOutputTokens } : {})
    }, network_requests: 0, invoice_hard_stop: false, deployment_ready: false
  };
}

export function validateLibraryApproval(approval, manifest, measurements, cleanup = false) {
  check(approval?.schema_version === 1 && approval.approved === true && approval.package_id === manifest.package_id
    && approval.measurements_sha256 === digest(measurements) && approval.index_name === manifest.index_name && approval.container === manifest.container,
  "Library cloud operations need their own package/measurement-bound approval");
  if (cleanup) return;
  check(Number.isFinite(Date.parse(approval.expires_at)) && Date.parse(approval.expires_at) > Date.now()
    && Number.isFinite(approval.cost?.estimate_inr) && approval.cost.estimate_inr > 0
    && Number.isFinite(approval.cost?.ceiling_inr) && approval.cost.ceiling_inr >= approval.cost.estimate_inr
    && Number.isFinite(approval.max_observed_search_cu_hours) && approval.max_observed_search_cu_hours > 0
    && approval.cost.invoice_hard_stop === false && approval.cost.excludes_existing_resource_charges === true
    && typeof approval.cost.pricing_basis === "string" && approval.cost.pricing_basis.trim()
    && approval.retention?.soft_deleted_bytes_may_be_billed === true
    && approval.retention?.decision === "retain-until-release-decision", "Library cost/retention approval is missing or expired");
}

export class LibraryLedger extends Ledger {
  constructor(folder, manifest, measurements, approval) {
    super(folder, manifest, measurements, approval);
    check(!existsSync(this.path) || (this.state.library_run === 1 && this.state.measurements_sha256 === digest(measurements)), "Unrelated or stale library ledger");
    this.state.library_run = 1;
    this.state.measurements_sha256 = digest(measurements);
    this.state.visual_relevance_method = measurements.visual_relevance_method;
  }
  reserve(kind, detail = {}) {
    const limit = this.measurements.operation_limits;
    check(["search_read", "search_write", "blob_read", "blob_write", "cleanup_search", "cleanup_blob", "embedding", "relevance"].includes(kind), "Unknown library operation class");
    const attempts = this.state.operations.filter((item) => item.kind === kind);
    if (kind === "embedding") {
      check(Number.isSafeInteger(detail.inputs) && detail.inputs > 0 && Number.isSafeInteger(detail.tokens) && detail.tokens > 0
        && attempts.length < limit.embedding_requests
        && sum(attempts, (entry) => entry.inputs) + detail.inputs <= limit.embedding_inputs
        && sum(attempts, (entry) => entry.tokens) + detail.tokens <= limit.embedding_tokens, "Library embedding allowance exhausted");
    } else if (kind === "relevance") {
      check(this.measurements.visual_relevance_method === captionMethod && detail.model === this.measurements.relevance_model
        && Number.isSafeInteger(detail.input_bytes) && detail.input_bytes > 0 && detail.input_bytes <= relevanceInputBytes
        && detail.output_tokens === relevanceOutputTokens && attempts.length < limit.relevance_requests
        && sum(attempts, (entry) => entry.input_bytes) + detail.input_bytes <= limit.relevance_input_bytes
        && sum(attempts, (entry) => entry.output_tokens) + detail.output_tokens <= limit.relevance_output_tokens,
      "Library relevance allowance exhausted or unapproved");
    } else {
      check(attempts.length < limit[kind], "Library operation allowance exhausted");
    }
    if (kind.startsWith("search_")) check((this.state.observed_search_cu_hours ?? 0) < this.approval.max_observed_search_cu_hours, "Observed Search allowance exhausted");
    const entry = { ...detail, sequence: this.state.operations.length, kind, status: "attempted" };
    this.state.operations.push(entry);
    this.save();
    return entry;
  }
}
export class LibraryCloud extends AzurePilot {
  marker() { return `book-library:${this.manifest.package_id}:${this.ledger.state.ownership_token}`; }
  async relevance(prompt, records) {
    const { judgeVisualRelevance, relevanceLimits, captionRelevanceMethod } = await runtimeContracts();
    check(captionRelevanceMethod === captionMethod && this.ledger.measurements.visual_relevance_method === captionMethod
      && this.env.AZURE_OPENAI_CHAT_DEPLOYMENT === this.ledger.measurements.relevance_model
      && relevanceLimits.inputBytes === relevanceInputBytes && relevanceLimits.outputTokens === relevanceOutputTokens,
    "Unapproved relevance model or request limits");
    return judgeVisualRelevance(prompt.question, records, this.env, AbortSignal.timeout(20000), (usage) => {
      this.ledger.state.relevance_usage ??= { input_tokens: 0, output_tokens: 0 };
      this.ledger.state.relevance_usage.input_tokens += usage.inputTokens;
      this.ledger.state.relevance_usage.output_tokens += usage.outputTokens;
      this.ledger.save();
    }, (url, init) => this.ledger.request("relevance", {
      model: this.env.AZURE_OPENAI_CHAT_DEPLOYMENT, input_bytes: Buffer.byteLength(init.body),
      output_tokens: relevanceOutputTokens, body_sha256: sha(init.body), prompt_id: prompt.id
    }, () => this.fetcher(url, init)), (text) => {
      const attempt = this.ledger.state.operations.filter((entry) => entry.kind === "relevance").length - 1;
      save(join(dirname(this.ledger.path), `relevance-response-${attempt}.json`), {
        package_id: this.manifest.package_id, prompt_id: prompt.id, response_text: text
      });
    });
  }
}

export async function publishLibrary(packageFolder, runFolder, manifest, ledger, cloud) {
  check(ledger.state.phase === "new" && ledger.state.operations.length === 0, "Library publication cannot be repeated; inspect receipts or clean up");
  check(!(await cloud.search("GET")) && !(await cloud.blob("blob_read", () => cloud.container.exists())), "Library resource name already exists");
  ledger.state.phase = "creating";
  ledger.state.claims.container = true; ledger.save();
  await cloud.blob("blob_write", () => cloud.container.create({ metadata: { pilot_package: manifest.package_id, pilot_run: ledger.state.ownership_token } }));
  check(!(await cloud.blob("blob_read", () => cloud.container.getAccessPolicy())).blobPublicAccess, "Library container must be private");
  ledger.state.claims.index = true; ledger.save();
  const createdSchema = await cloud.search("PUT", "", { ...manifest.provisioning_schema, description: cloud.marker() });
  save(join(runFolder, "created-schema-readback.json"), createdSchema ?? null);
  check(createdSchema?.description === cloud.marker() && finalSchemaMatches(createdSchema, manifest.provisioning_schema), "Library create schema/ownership mismatch");
  for (const asset of manifest.assets) {
    const bytes = boundedAsset(packageFolder, asset);
    await cloud.blob("blob_write", () => cloud.container.getBlockBlobClient(asset.path).uploadData(bytes, {
      conditions: { ifNoneMatch: "*" }, blobHTTPHeaders: { blobContentType: "image/jpeg", blobCacheControl: "private, no-store" }
    }));
  }
  ledger.state.vector_batches = [];
  for (const [index, inputs] of chunks(manifest.embedding_inputs, batchSize).entries()) {
    const vectors = await cloud.embeddings(inputs.map((input) => input.text));
    check(vectors.length === inputs.length && vectors.every((vector) => vector.length === 1536 && vector.every((value) => Number.isFinite(Math.fround(value)))), "Invalid library embeddings");
    const cache = { model: manifest.embedding_model, dimensions: 1536, input_hashes: inputs.map((input) => input.sha256), vectors };
    save(join(runFolder, `vectors-${index}.json`), cache);
    ledger.state.vector_batches.push(digest(cache)); ledger.save();
    const records = manifest.documents.slice(index * batchSize, (index + 1) * batchSize);
    const body = { value: records.map((record, offset) => ({ ...record, text_vector: vectors[offset], "@search.action": "upload" })) };
    check(Buffer.byteLength(JSON.stringify(body)) <= 8388608, "Index batch exceeds its byte bound");
    const result = await cloud.search("POST", "/docs/index", body);
    check(result?.value?.length === records.length && new Set(result.value.map((item) => item.key)).size === records.length
      && result.value.every((item) => item.status === true && records.some((record) => record.id === item.key)), "Partial library indexing result");
  }
  ledger.state.phase = "published"; ledger.save();
}

export async function verifyLibrary(runFolder, manifest, ledger, cloud, sleep = (ms) => new Promise((done) => setTimeout(done, ms))) {
  check(ledger.state.phase === "published", "Complete library publication is required");
  const schema = await cloud.search("GET");
  save(join(runFolder, "provisioning-schema-readback.json"), schema ?? null);
  check(schema?.description === cloud.marker() && finalSchemaMatches(schema, manifest.provisioning_schema), "Library provisioning/ownership mismatch");
  const properties = await cloud.blob("blob_read", () => cloud.container.getProperties());
  const policy = await cloud.blob("blob_read", () => cloud.container.getAccessPolicy());
  check(properties.metadata?.pilot_package === manifest.package_id && properties.metadata?.pilot_run === ledger.state.ownership_token && !policy.blobPublicAccess, "Library Blob ownership/privacy mismatch");
  let count;
  for (let attempt = 0; attempt < 4; attempt++) {
    count = (await cloud.search("POST", "/docs/search", { search: "*", top: 0, count: true }))?.["@odata.count"];
    if (count === manifest.documents.length) break;
    if (attempt < 3) await sleep(1000 * (attempt + 1));
  }
  check(count === manifest.documents.length, "Library key count differs");
  const offsets = new Map(manifest.documents.map((record, index) => [record.id, index]));
  for (const expected of chunks(manifest.documents, 100)) {
    const caches = new Map();
    for (const document of expected) {
      const index = Math.floor(offsets.get(document.id) / batchSize);
      if (caches.has(index)) continue;
      const cache = readJson(join(runFolder, `vectors-${index}.json`));
      const inputs = manifest.embedding_inputs.slice(index * batchSize, (index + 1) * batchSize);
      check(digest(cache) === ledger.state.vector_batches[index] && cache.model === manifest.embedding_model && cache.dimensions === 1536
        && canonical(cache.input_hashes) === canonical(inputs.map((input) => input.sha256)), "Library vector cache differs");
      caches.set(index, cache.vectors);
    }
    let rows;
    for (let attempt = 0; attempt < 4; attempt++) {
      const result = await cloud.search("POST", "/docs/search", {
        search: "*", top: expected.length, count: true, filter: `search.in(id, '${expected.map((record) => record.id).join(",")}', ',')`
      });
      if (result?.["@odata.count"] === expected.length && result.value?.length === expected.length) { rows = result.value; break; }
      if (attempt < 3) await sleep(1000 * (attempt + 1));
    }
    check(rows && new Set(rows.map((record) => record.id)).size === expected.length, "Library keys were not reconciled");
    for (const document of expected) {
      const offset = offsets.get(document.id), vector = caches.get(Math.floor(offset / batchSize))[offset % batchSize];
      const actual = rows.find((record) => record.id === document.id);
      check(expectedFields(actual, document) && actual.text_vector?.length === 1536
        && actual.text_vector.every((value, dimension) => Number.isFinite(value)
          && Math.abs(value - Math.fround(vector[dimension])) <= Math.max(1e-8, Math.abs(value) * 1e-6)), "Library text/vector readback differs");
    }
  }
  for (const asset of manifest.assets) {
    await cloud.blob("blob_read", async () => {
      const response = await cloud.container.getBlobClient(asset.path).download(0, asset.bytes + 1, {
        maxRetryRequests: 0, abortSignal: AbortSignal.timeout(20000)
      });
      check(response.contentLength === asset.bytes && response.readableStreamBody, "Library asset length mismatch");
      const buffers = []; let size = 0;
      for await (const chunk of response.readableStreamBody) {
        size += chunk.length;
        if (size > asset.bytes) { response.readableStreamBody.destroy(); throw new Error("Library asset exceeds bound"); }
        buffers.push(Buffer.from(chunk));
      }
      check(size === asset.bytes && sha(Buffer.concat(buffers)) === asset.sha256, "Library asset readback differs");
    });
  }
  ledger.state.phase = "locking-schema"; ledger.save();
  await cloud.search("PUT", "", { ...manifest.schema, description: cloud.marker() }, false, schema["@odata.etag"]);
  const finalSchema = await cloud.search("GET");
  save(join(runFolder, "final-schema-readback.json"), finalSchema ?? null);
  check(finalSchema?.description === cloud.marker() && finalSchemaMatches(finalSchema, manifest.schema), "Library final schema differs");
  ledger.state.phase = "verified"; ledger.save();
}

export function calibrateLibrary(manifest, rows) {
  const cutoffs = {};
  for (const id of Object.keys(manifest.registry.books)) {
    const gold = rows.flatMap((row) => row.expected_ids.filter((key) => manifest.documents.some((record) => record.id === key && record.book_id === id))
      .map((key) => row.records.find((record) => record.id === key)?.cosine_similarity));
    const negatives = rows.flatMap((row) => row.records.filter((record) => record.book_id === id && !row.allowed_ids.includes(record.id))
      .map((record) => record.cosine_similarity)).filter((value) => value !== null);
    check(gold.length >= 2 && gold.every((value) => Number.isFinite(value)) && negatives.length > 0, "Missing per-book calibration telemetry");
    const floor = Math.min(...gold), ceiling = Math.max(...negatives);
    check(ceiling < floor, "A book cannot separate relevant and unrelated calibration visuals");
    cutoffs[id] = (ceiling + floor) / 2;
  }
  return cutoffs;
}

export async function evaluateLibrary(runFolder, manifest, benchmark, ledger, cloud) {
  validateBenchmark(benchmark, manifest);
  check(ledger.state.phase === "verified" && !ledger.state.evaluation_attempts?.length && !existsSync(join(runFolder, "evaluation.json")), "Library checks cannot be repeated");
  const { supplementSearchBody, visualCosineSimilarity, selectRelevantVisuals } = await runtimeContracts();
  const rows = [], prompts = ["calibration", "check"].flatMap((split) => benchmark.questions.filter((prompt) => prompt.split === split));
  const captionMode = ledger.measurements.visual_relevance_method === captionMethod;
  const bindingFilter = Object.entries(manifest.registry.books).map(([id, release]) => `(book_id eq '${id}' and release_id eq '${release.release_id}' and source_sha256 eq '${release.source_sha256}')`).join(" or ");
  let cutoffs;
  ledger.state.phase = "calibrating"; ledger.save();
  for (const prompt of prompts) {
    if (prompt.split === "check" && !cutoffs) {
      if (captionMode) {
        check(rows.every((row) => row.passed === true), "Query-aware calibration failed; do not retune or repeat this run");
        cutoffs = {};
        ledger.state.relevance_calibrated = true;
      } else cutoffs = calibrateLibrary(manifest, rows);
      ledger.state.cutoffs = cutoffs; ledger.state.phase = "checking"; ledger.save();
    }
    ledger.state.evaluation_attempts = [...(ledger.state.evaluation_attempts ?? []), prompt.id]; ledger.save();
    const text = `${prompt.question}\n${prompt.question}`, [vector] = await cloud.embeddings([text]);
    const result = await cloud.search("POST", "/docs/search", supplementSearchBody(text, vector,
      `metadata_version eq '1' and metadata_status eq 'reviewed' and (${bindingFilter}) and allowed_audience eq 'all_authenticated' and record_type eq 'visual' and review_status eq 'retrieval-approved'`, "visual"));
    save(join(runFolder, `evaluation-response-${ledger.state.evaluation_attempts.length - 1}.json`), {
      package_id: manifest.package_id, prompt_id: prompt.id, response: result ?? null
    });
    check(Array.isArray(result?.value) && result.value.length <= 12 && new Set(result.value.map((record) => record.id)).size === result.value.length
      && result.value.every((record) => manifest.documents.some((expected) => record.id === expected.id && expectedFields(record, expected))), "Unexpected library evaluation record");
    const records = result.value.map((record) => ({ id: record.id, book_id: record.book_id, cosine_similarity: visualCosineSimilarity(record) }));
    const chosen = captionMode ? await cloud.relevance(prompt, result.value) : null;
    if (chosen) check(chosen.length <= 3 && new Set(chosen.map((record) => record.id)).size === chosen.length
      && chosen.every((record) => result.value.some((candidate) => record.id === candidate.id && expectedFields(record, candidate))), "Unexpected relevance selection");
    const displayed = chosen ? chosen.map((record) => record.id)
      : cutoffs ? selectRelevantVisuals(result.value, (record) => cutoffs[record.book_id]).map((record) => record.id) : [];
    rows.push({ ...prompt, records, displayed_ids: displayed, ...(captionMode || cutoffs ? {
      passed: prompt.expected_ids.every((id) => displayed.includes(id)) && displayed.every((id) => prompt.allowed_ids.includes(id))
    } : {}) });
    save(join(runFolder, "evaluation-progress.json"), { package_id: manifest.package_id, cutoffs: cutoffs ?? null, rows });
  }
  const report = { package_id: manifest.package_id, benchmark_sha256: digest(benchmark), visual_relevance_method: ledger.measurements.visual_relevance_method, cutoffs, rows,
    ...(captionMode ? { calibration_passed: ledger.state.relevance_calibrated === true, relevance_model: ledger.measurements.relevance_model } : {}),
    fixed_checks_passed: !!cutoffs && rows.filter((row) => row.split === "check").every((row) => row.passed === true),
    real_app_acceptance: "not_run", classification: "Engineering retrieval checks, not clinical or hosted-app acceptance" };
  save(join(runFolder, "evaluation.json"), report);
  ledger.state.evaluation_sha256 = digest(report); ledger.state.phase = report.fixed_checks_passed ? "checked" : "checks-failed"; ledger.save();
  return report;
}

export async function prepareLibraryActivation(runFolder, manifest, benchmark, ledger) {
  check(ledger.state.phase === "checked", "Passing frozen library checks are required");
  const report = readJson(join(runFolder, "evaluation.json"));
  check(digest(report) === ledger.state.evaluation_sha256 && report.fixed_checks_passed === true && report.package_id === manifest.package_id
    && report.benchmark_sha256 === digest(benchmark) && report.visual_relevance_method === ledger.measurements.visual_relevance_method, "Stale library evaluation");
  const { bookReleaseRegistrySchema } = await runtimeContracts();
  const registry = structuredClone(manifest.registry);
  const captionMode = report.visual_relevance_method === captionMethod;
  if (captionMode) check(report.calibration_passed === true && ledger.state.relevance_calibrated === true
    && report.relevance_model === ledger.measurements.relevance_model, "Missing query-aware calibration");
  else for (const [id, release] of Object.entries(registry.books)) release.min_cosine_similarity = report.cutoffs[id];
  bookReleaseRegistrySchema.parse(registry);
  if (!captionMode) check(Object.values(registry.books).every((release) => Number.isFinite(release.min_cosine_similarity)), "Incomplete per-book calibration");
  const activation = { schema_version: 1, package_id: manifest.package_id, evaluation_sha256: digest(report),
    registry, settings: { ENABLE_BOOK_VISUALS: "false", ENABLE_BOOK_OCR_EVIDENCE: "false", BOOK_SUPPLEMENT_INDEX: manifest.index_name,
      BOOK_ASSET_CONTAINER: manifest.container, BOOK_SUPPLEMENT_REGISTRY: canonical(registry), AZURE_OPENAI_EMBEDDING_DEPLOYMENT: targets.embedding_deployment,
      BOOK_VISUAL_RELEVANCE_METHOD: report.visual_relevance_method,
      ...(captionMode ? { AZURE_OPENAI_CHAT_DEPLOYMENT: report.relevance_model } : {}) },
    remove_settings: ["BOOK_SUPPLEMENT_RELEASE", "BOOK_SUPPLEMENT_SOURCE_SHA256", "BOOK_SUPPLEMENT_BOOK_ID", "BOOK_VISUAL_MIN_COSINE_SIMILARITY", "BOOK_VISUAL_MIN_SCORE"],
    deployment_ready: false, remaining_gates: ["Real signed-in app acceptance", "Production release approval", "Hosted verification"], network_requests: 0 };
  check(!existsSync(join(runFolder, "activation.json")), "Activation handoff already exists");
  save(join(runFolder, "activation.json"), activation);
  ledger.state.phase = "activation-prepared"; ledger.save();
  return activation;
}

async function main() {
  check(process.versions.node.split(".")[0] === "24", "Use Node.js 24");
  const [command, ...args] = process.argv.slice(2);
  check(["dry-run", "publish", "verify", "evaluate", "activation", "cleanup"].includes(command) && args.length % 2 === 0, "Invalid library command/options");
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    check(["--package", "--benchmark", "--tokenizer-root", "--container", "--run", "--approval", "--confirm-disabled", "--relevance-method"].includes(args[index]) && !Object.hasOwn(options, args[index]), "Unknown or duplicate library option");
    options[args[index]] = args[index + 1];
  }
  check(options["--package"] && options["--benchmark"] && options["--tokenizer-root"], "--package, --benchmark and --tokenizer-root are required");
  const packageFolder = resolve(options["--package"]), manifest = await loadLibraryPackage(packageFolder, options["--container"], { verifyAssets: command !== "cleanup" });
  const benchmark = readJson(resolve(options["--benchmark"]));
  const measurements = measureLibrary(manifest, benchmark, tokenizer(options["--tokenizer-root"]), options["--relevance-method"]);
  if (command === "dry-run") { console.log(JSON.stringify({ ...measurements, measurements_sha256: digest(measurements) })); return; }
  check(options["--run"] && options["--approval"], "A new private --run and separate --approval are required");
  const runFolder = resolve(options["--run"]);
  privateFolder(runFolder);
  const runLocation = relative(packageFolder, runFolder);
  check(runLocation && (runLocation.startsWith(`..${sep}`) || isAbsolute(runLocation)), "Keep run state outside the immutable package");
  const approval = readJson(resolve(options["--approval"]));
  validateLibraryApproval(approval, manifest, measurements, command === "cleanup" || command === "activation");
  check(command === "publish" || existsSync(join(runFolder, "run.json")), "Existing library run ledger is required");
  mkdirSync(runFolder, { recursive: true });
  const lock = join(runFolder, ".command.lock"), descriptor = openSync(lock, "wx");
  writeFileSync(descriptor, String(process.pid));
  try {
    const ledger = new LibraryLedger(runFolder, manifest, measurements, approval);
    if (command === "activation") {
      console.log(JSON.stringify(await prepareLibraryActivation(runFolder, manifest, benchmark, ledger))); return;
    }
    if (command !== "cleanup") {
      const phases = { publish: "new", verify: "published", evaluate: "verified" };
      check(ledger.state.phase === phases[command], "Command is out of phase; no requests or cleanup performed");
    }
    if (command === "cleanup") check(ledger.state.phase !== "activation-prepared" || options["--confirm-disabled"] === "true", "Confirm deployed supplements are disabled before deleting activated resources");
    const cloud = new LibraryCloud(manifest, ledger, { ...process.env, BOOK_PILOT_TOKENIZER_ROOT: options["--tokenizer-root"] });
    try {
      const result = command === "publish" ? await publishLibrary(packageFolder, runFolder, manifest, ledger, cloud)
        : command === "verify" ? await verifyLibrary(runFolder, manifest, ledger, cloud)
          : command === "evaluate" ? await evaluateLibrary(runFolder, manifest, benchmark, ledger, cloud)
            : await cleanupOwnedResources(runFolder, manifest, ledger, cloud);
      if (command === "evaluate") check(result.fixed_checks_passed, "Frozen library checks failed; do not retune or repeat them");
      console.log(JSON.stringify(result ?? { phase: ledger.state.phase, package_id: manifest.package_id }));
    } catch (error) {
      if (command !== "cleanup" && ledger.state.phase !== "new") {
        try { await cleanupOwnedResources(runFolder, manifest, ledger, cloud); }
        catch (cleanupError) { throw new AggregateError([error, cleanupError], "Library operation and cleanup failed; inspect private receipts"); }
      }
      throw error;
    }
  } finally { closeSync(descriptor); unlinkSync(lock); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(`${error.name}: ${error.message}`); process.exitCode = 1; });
}
