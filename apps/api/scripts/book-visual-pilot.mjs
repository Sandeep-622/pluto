import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, openSync, closeSync, unlinkSync, existsSync, statSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { BlobServiceClient } from "@azure/storage-blob";
import { build } from "esbuild";

const hashPattern = /^[a-f0-9]{64}$/;
const root = fileURLToPath(new URL("../../..", import.meta.url));
export const visualRelevanceMethod = "cosine-vector-debug-v1";
export const limits = Object.freeze({
  embedding_inputs: 20, search_read: 70, search_write: 4, blob_read: 30, blob_write: 11,
  cleanup_search: 8, cleanup_blob: 8, chat_requests: 2, chat_input_bytes: 131072, chat_output_tokens: 7200,
  native_search: 1, supplement_search: 1
});
export const targets = Object.freeze({
  search_endpoint: "https://pluto-ai-search.search.windows.net/",
  openai_endpoint: "https://pluto-openai-936638.openai.azure.com/",
  blob_origin: "https://plutostorageaccount0.blob.core.windows.net",
  embedding_deployment: "pluto-text-embedding-3-small",
  chat_deployment: "gpt-6-luna", native_index: "pluto-library-native-v1-validation"
});
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}
export const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const digest = (value) => sha(canonical(value));
function requireThat(condition, message) { if (!condition) throw new Error(message); }
function readJson(path, maximum = 8388608) {
  requireThat(statSync(path).size <= maximum, "Local JSON exceeds its size bound");
  return JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
}
function atomicJson(path, value) {
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${canonical(value)}\n`, { flag: "wx" });
  try { renameSync(temporary, path); } finally { if (existsSync(temporary)) unlinkSync(temporary); }
}
function privatePath(path) {
  let current = resolve(path);
  while (true) {
    requireThat(!existsSync(join(current, ".git")), "Private pilot data must be outside Git");
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
}
export function boundedAsset(packageDir, asset) {
  requireThat(Number.isSafeInteger(asset.bytes) && asset.bytes > 0 && asset.bytes <= 8388608
    && hashPattern.test(asset.sha256)
    && new RegExp(`^[a-f0-9]{64}/${asset.sha256}\\.jpg$`).test(asset.path), "Invalid asset manifest");
  const path = join(packageDir, "assets", ...asset.path.split("/"));
  requireThat(statSync(path).size === asset.bytes, "Asset byte count mismatch");
  const bytes = readFileSync(path);
  requireThat(sha(bytes) === asset.sha256 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    && bytes.at(-2) === 255 && bytes.at(-1) === 217, "Asset hash or JPEG mismatch");
  return bytes;
}
let runtime;
export async function runtimeContracts() {
  if (!runtime) runtime = (async () => {
    const result = await build({
      stdin: { contents: `export {supplementSchema,supplementSearchBody,visualCosineSimilarity,selectRelevantVisuals} from "./apps/api/src/server/book-supplements.ts";
        export {captionRelevanceMethod,relevanceLimits,judgeVisualRelevance,visualRelevanceRequest,visualRelevanceMetadata,relevanceCandidates} from "./apps/api/src/server/book-visual-relevance.ts";
        export {bookCatalog,indexedMetadata} from "./apps/api/src/server/book-catalog.ts";
        export {bookReleaseRegistrySchema} from "./apps/api/src/server/book-releases.ts";`, resolveDir: root },
      bundle: true, platform: "node", target: "node24", format: "esm", write: false
    });
    return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
  })();
  return runtime;
}
export async function loadPackage(packageDir, { verifyAssets = true } = {}) {
  privatePath(packageDir);
  const manifest = readJson(join(packageDir, "manifest.json"));
  const { package_id: identity, ...bound } = manifest;
  requireThat(hashPattern.test(identity) && digest(bound) === identity, "Package identity mismatch");
  requireThat(manifest.schema_version === 1 && manifest.book_id === "khanna-dermatology-std"
    && hashPattern.test(manifest.release_id) && hashPattern.test(manifest.source_sha256)
    && manifest.embedding_model === "text-embedding-3-small" && manifest.dimensions === 1536
    && manifest.network_requests === 0 && manifest.deployment_ready === false, "Unexpected pilot contract");
  requireThat(/^pluto-book-supplements-khanna-test-[a-z0-9]{8}$/.test(manifest.index_name)
    && /^pluto-book-assets-khanna-test-[a-z0-9]{8}$/.test(manifest.container)
    && manifest.index_name.slice(-8) === manifest.container.slice(-8), "Unsafe test resource names");
  const review = readJson(join(packageDir, "source-review.json"));
  requireThat(digest(review) === manifest.review_sha256 && review.release_id === manifest.release_id
    && review.rights?.all_authenticated === true && typeof review.rights.basis === "string"
    && review.rights.basis.trim() && Array.isArray(review.prose) && review.prose.length === 0, "Review admission mismatch");
  const { supplementSchema, bookCatalog, indexedMetadata } = await runtimeContracts();
  const book = bookCatalog.find((item) => item.bookId === manifest.book_id);
  requireThat(book, "Book is absent from application catalogue");
  const metadata = indexedMetadata(book);
  requireThat(Array.isArray(manifest.documents) && manifest.documents.length > 0 && manifest.documents.length <= 5, "Pilot record limit exceeded");
  const ids = new Set();
  const expectedAssets = new Map();
  for (const raw of manifest.documents) {
    const record = supplementSchema.parse(raw);
    requireThat(!ids.has(record.id) && record.record_type === "visual" && record.review_status === "retrieval-approved"
      && !Object.hasOwn(raw, "chunk") && !Object.hasOwn(raw, "text_vector")
      && record.release_id === manifest.release_id && record.source_sha256 === manifest.source_sha256
      && record.kind && record.caption && manifest.selected_pages.includes(record.physical_page), "Unapproved or duplicate visual record");
    ids.add(record.id);
    for (const [key, value] of Object.entries(metadata)) requireThat(canonical(record[key]) === canonical(value), "Canonical book metadata mismatch");
    requireThat(review.visuals.some((item) => item.id === record.id && item.status === "retrieval-approved"
      && item.caption === record.caption && item.kind === record.kind && item.page === record.physical_page
      && hashPattern.test(item.record_sha256) && hashPattern.test(item.raw_caption_sha256)
      && item.caption_word_indices?.length > 0 && item.source_review_note), "Visual is absent from reviewed decisions");
    for (const variant of ["thumbnail", "display"]) {
      requireThat(hashPattern.test(record[`${variant}_sha256`]) && record[`${variant}_bytes`] > 0, "Missing asset variant");
      expectedAssets.set(`${manifest.release_id}/${record[`${variant}_sha256`]}.jpg`, record[`${variant}_bytes`]);
    }
  }
  requireThat(manifest.assets.length === expectedAssets.size && manifest.assets.length <= 10
    && new Set(manifest.assets.map((item) => item.path)).size === manifest.assets.length, "Unexpected asset set");
  for (const asset of manifest.assets) {
    requireThat(expectedAssets.get(asset.path) === asset.bytes, "Unreferenced package asset");
    if (verifyAssets) boundedAsset(packageDir, asset);
  }
  requireThat(manifest.embedding_inputs.length === ids.size && new Set(manifest.embedding_inputs.map((item) => item.id)).size === ids.size, "Embedding input set mismatch");
  for (const [index, input] of manifest.embedding_inputs.entries()) {
    const record = manifest.documents.find((item) => item.id === input.id);
    requireThat(record && input.id === manifest.documents[index].id && sha(input.text) === input.sha256
      && input.text === `${record.title}\nPhysical PDF page ${record.physical_page}\n${record.retrieval_text}`, "Embedding input hash or text mismatch");
  }
  const vector = manifest.schema.fields.find((field) => field.name === "text_vector");
  requireThat(manifest.schema.name === manifest.index_name && vector?.dimensions === 1536 && vector.retrievable === false, "Invalid final Search schema");
  const profile = manifest.schema.vectorSearch.profiles.find((item) => item.name === vector.vectorSearchProfile);
  const algorithm = manifest.schema.vectorSearch.algorithms.find((item) => item.name === profile?.algorithm);
  requireThat(algorithm?.kind === "hnsw" && algorithm.hnswParameters?.metric === "cosine", "Visual relevance requires the verified cosine index metric");
  const provisioning = structuredClone(manifest.schema);
  provisioning.fields.find((field) => field.name === "text_vector").retrievable = true;
  requireThat(canonical(provisioning) === canonical(manifest.provisioning_schema), "Provisioning schema differs");
  const fields = new Set(manifest.schema.fields.map((field) => field.name));
  for (const record of manifest.documents) requireThat(Object.keys(record).every((key) => fields.has(key)), "Unexpected indexed field");
  const prompts = manifest.questions.prompts;
  requireThat(Array.isArray(prompts) && prompts.length === 14 && new Set(prompts.map((prompt) => prompt.id)).size === 14, "Frozen prompt count differs");
  const counts = {};
  for (const prompt of prompts) {
    requireThat(typeof prompt.question === "string" && prompt.question.length > 0 && prompt.question.length <= 1000
      && ["calibration", "check"].includes(prompt.split) && ["positive", "paraphrase", "no-match"].includes(prompt.kind)
      && (prompt.kind === "no-match" ? prompt.expected_id === null : ids.has(prompt.expected_id)), "Invalid frozen gold prompt");
    const key = `${prompt.split}:${prompt.kind}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  requireThat(canonical(counts) === canonical({
    "calibration:positive": 1, "calibration:paraphrase": 1, "calibration:no-match": 2,
    "check:positive": 4, "check:paraphrase": 4, "check:no-match": 2
  }) && ids.has(manifest.questions.app_expected_id) && manifest.questions.app_question, "Frozen evaluation split differs");
  return manifest;
}
export function tokenizer(tokenizerRoot) {
  const require = createRequire(join(resolve(tokenizerRoot), "package.json"));
  const { encodingForModel } = require("js-tiktoken");
  return encodingForModel("text-embedding-3-small");
}
export function measure(manifest, codec) {
  const documents = manifest.embedding_inputs.map((item) => ({ id: item.id, sha256: item.sha256, tokens: codec.encode(item.text).length }));
  const queries = manifest.questions.prompts.map((item) => ({
    id: item.id, tokens: codec.encode(`${item.question}\n${item.question}`).length
  }));
  return {
    package_id: manifest.package_id, documents, queries, tokenizer: "js-tiktoken/cl100k_base",
    visual_relevance_method: visualRelevanceMethod,
    document_tokens: documents.reduce((sum, item) => sum + item.tokens, 0),
    frozen_query_tokens: queries.reduce((sum, item) => sum + item.tokens, 0),
    app_embedding_token_reservation: 6144, app_chat_input_byte_reservation: limits.chat_input_bytes,
    native_vectorizer_token_reservation: 6144,
    search_compute_cu_hour_allowance: 1, search_storage_gb_month_allowance: 0.01,
    app_chat_output_token_reservation: limits.chat_output_tokens,
    unique_asset_bytes: manifest.assets.reduce((sum, item) => sum + item.bytes, 0),
    asset_count: manifest.assets.length, limits, targets, soft_delete_retention_days: 7,
    app_chat_input_measurement: "Conservative serialized UTF-8 byte limit, not an exact model-token count.",
    search_cost_measurement: "CU/storage allowances, not measured usage or an Azure invoice cap; active-index background compute is billed separately from request headers.",
    network_requests: 0, cloud_approval: "required"
  };
}
export function validateApproval(approval, manifest, measurements, now = Date.now()) {
  requireThat(approval.approved === true && approval.package_id === manifest.package_id
    && measurements.visual_relevance_method === visualRelevanceMethod
    && approval.measurements_sha256 === digest(measurements)
    && Number.isFinite(Date.parse(approval.expires_at)) && Date.parse(approval.expires_at) > now
    && Number.isFinite(approval.budget_inr) && approval.budget_inr > 0
    && canonical(approval.limits) === canonical(limits) && canonical(approval.targets) === canonical(targets),
  "Missing, expired or mismatched spending approval");
  const rates = approval.rates;
  const names = ["embedding_million_inr", "search_cu_hour_inr", "search_gb_month_inr", "blob_read_inr",
    "blob_write_inr", "storage_retention_inr", "chat_input_million_inr", "chat_output_million_inr", "other_cost_allowance_inr"];
  requireThat(rates && names.every((name) => Number.isFinite(rates[name]) && rates[name] >= 0)
    && typeof approval.price_basis === "string" && approval.price_basis.trim(), "Current price basis is required");
  const estimate = (measurements.document_tokens + measurements.frozen_query_tokens + measurements.app_embedding_token_reservation
    + measurements.native_vectorizer_token_reservation) * rates.embedding_million_inr / 1e6
    + measurements.search_compute_cu_hour_allowance * rates.search_cu_hour_inr
    + measurements.search_storage_gb_month_allowance * rates.search_gb_month_inr
    + (limits.blob_read + limits.cleanup_blob) * rates.blob_read_inr + limits.blob_write * rates.blob_write_inr
    + rates.storage_retention_inr + limits.chat_input_bytes * rates.chat_input_million_inr / 1e6
    + limits.chat_output_tokens * rates.chat_output_million_inr / 1e6 + rates.other_cost_allowance_inr;
  requireThat(estimate <= approval.budget_inr, "Bounded test estimate exceeds approved spending");
  return { estimate_inr: estimate, excludes_existing_resource_charges: true, invoice_hard_stop: false };
}
export class Ledger {
  constructor(folder, manifest, measurements, approval) {
    privatePath(folder);
    this.path = join(folder, "run.json");
    this.manifest = manifest;
    this.measurements = measurements;
    this.approval = approval;
    this.state = existsSync(this.path) ? readJson(this.path) : {
      package_id: manifest.package_id, approval_sha256: digest(approval),
      ownership_token: randomBytes(16).toString("hex"), claims: {}, phase: "new", operations: [],
      visual_relevance_method: visualRelevanceMethod
    };
    requireThat(this.state.package_id === manifest.package_id && this.state.approval_sha256 === digest(approval), "Run belongs to another package or approval");
  }
  save() { atomicJson(this.path, this.state); }
  reserve(kind, detail = {}) {
    requireThat(Object.hasOwn(limits, kind) || kind === "embedding", "Unknown operation class");
    if (kind === "embedding") {
      requireThat(Number.isSafeInteger(detail.inputs) && detail.inputs > 0
        && Number.isSafeInteger(detail.tokens) && detail.tokens > 0, "Invalid embedding reservation");
      const attempts = this.state.operations.filter((item) => item.kind === kind);
      requireThat(attempts.reduce((sum, item) => sum + item.inputs, 0) + detail.inputs <= limits.embedding_inputs
        && attempts.reduce((sum, item) => sum + item.tokens, 0) + detail.tokens <= this.measurements.document_tokens
          + this.measurements.frozen_query_tokens + this.measurements.app_embedding_token_reservation, "Embedding attempt/token limit exhausted");
    } else {
      requireThat(this.state.operations.filter((item) => item.kind === kind).length < limits[kind], `${kind} operation limit exhausted`);
    }
    if (kind.startsWith("search_")) requireThat((this.state.observed_search_cu_hours ?? 0)
      < this.measurements.search_compute_cu_hour_allowance, "Observed Search CU allowance exhausted");
    const entry = { sequence: this.state.operations.length, kind, ...detail, status: "attempted" };
    this.state.operations.push(entry);
    this.save();
    return entry;
  }
  searchUsage(response) {
    const raw = response.headers.get("x-ms-azs-compute-units-consumed");
    const value = raw === null ? null : Number(raw);
    if (value !== null && Number.isFinite(value) && value >= 0) this.state.observed_search_cu_hours = (this.state.observed_search_cu_hours ?? 0) + value;
    else this.state.search_responses_without_cu_usage = (this.state.search_responses_without_cu_usage ?? 0) + 1;
    this.save();
  }
  async request(kind, detail, operation) {
    const entry = this.reserve(kind, detail);
    try {
      const result = await operation();
      entry.status = "succeeded";
      this.save();
      return result;
    } catch (error) {
      entry.status = "uncertain";
      entry.error_type = error instanceof Error ? error.name : "unknown";
      this.save();
      throw error;
    }
  }
}
export class AzurePilot {
  constructor(manifest, ledger, env = process.env, fetcher = fetch) {
    this.manifest = manifest;
    this.ledger = ledger;
    this.fetcher = fetcher;
    this.env = env;
    for (const name of ["AZURE_SEARCH_ENDPOINT", "AZURE_SEARCH_API_KEY", "AZURE_OPENAI_ENDPOINT", "AZURE_OPENAI_API_KEY", "AZURE_OPENAI_EMBEDDING_DEPLOYMENT", "BOOK_ASSET_CONNECTION_STRING"]) requireThat(env[name], `Missing ${name}`);
    for (const name of ["AZURE_SEARCH_ENDPOINT", "AZURE_OPENAI_ENDPOINT"]) {
      const url = new URL(env[name]);
      requireThat(url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash && url.pathname === "/", "Unexpected Azure endpoint");
    }
    this.container = BlobServiceClient.fromConnectionString(env.BOOK_ASSET_CONNECTION_STRING,
      { retryOptions: { maxTries: 1, tryTimeoutInMs: 20000 }, serviceVersion: "2023-11-03" }).getContainerClient(manifest.container);
    requireThat(new URL(env.AZURE_SEARCH_ENDPOINT).href === targets.search_endpoint
      && new URL(env.AZURE_OPENAI_ENDPOINT).href === targets.openai_endpoint
      && new URL(this.container.url).origin === targets.blob_origin
      && env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT === targets.embedding_deployment, "Azure resources differ from approved targets");
  }
  marker() { return `khanna-pilot:${this.manifest.package_id}:${this.ledger.state.ownership_token}`; }
  async search(method, suffix = "", body, cleanup = false, etag) {
    const base = this.env.AZURE_SEARCH_ENDPOINT.replace(/\/$/, "");
    const version = this.env.AZURE_SEARCH_API_VERSION ?? "2026-08-01-preview";
    const kind = cleanup ? "cleanup_search" : method === "GET" || suffix.includes("/search") ? "search_read" : "search_write";
    return this.ledger.request(kind, { method, target: this.manifest.index_name, body_sha256: body ? digest(body) : null }, async () => {
      const response = await this.fetcher(`${base}/indexes/${this.manifest.index_name}${suffix}?api-version=${encodeURIComponent(version)}`, {
        method, headers: { "Content-Type": "application/json", "api-key": this.env.AZURE_SEARCH_API_KEY,
          ...(method === "PUT" && this.ledger.state.phase === "creating" ? { "If-None-Match": "*" } : {}),
          ...(etag ? { "If-Match": etag } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000), cache: "no-store", redirect: "error"
      });
      this.ledger.searchUsage(response);
      if (response.status === 404 && (method === "GET" || method === "DELETE")) return undefined;
      requireThat(response.ok, `Pilot Search ${method} failed with status ${response.status}`);
      return response.status === 204 ? {} : await response.json();
    });
  }
  async nativeContract() {
    return this.ledger.request("search_read", { method: "GET", target: targets.native_index }, async () => {
      const response = await this.fetcher(`${targets.search_endpoint}indexes/${targets.native_index}?api-version=${encodeURIComponent(this.env.AZURE_SEARCH_API_VERSION ?? "2026-08-01-preview")}`, {
        headers: { "api-key": this.env.AZURE_SEARCH_API_KEY }, signal: AbortSignal.timeout(20000), redirect: "error"
      });
      this.ledger.searchUsage(response);
      requireThat(response.ok, "Cannot verify native vectorizer configuration");
      const schema = await response.json();
      const vectorField = schema.fields?.find((field) => field.name === "text_vector");
      const profile = schema.vectorSearch?.profiles?.find((item) => item.name === vectorField?.vectorSearchProfile);
      const vectorizer = schema.vectorSearch?.vectorizers?.find((item) => item.name === profile?.vectorizer);
      const parameters = vectorizer?.azureOpenAIParameters;
      requireThat(vectorizer?.kind === "azureOpenAI" && vectorField?.dimensions === 1536
        && parameters?.modelName === "text-embedding-3-small" && parameters?.deploymentId === targets.embedding_deployment
        && new URL(parameters.resourceUri).href === targets.openai_endpoint, "Native vectorizer differs from the costed model/deployment");
      this.ledger.state.native_schema_sha256 = digest(schema);
      this.ledger.save();
    });
  }
  blob(kind, operation, cleanup = false) {
    return this.ledger.request(cleanup ? "cleanup_blob" : kind, { target: this.manifest.container }, operation);
  }
  async embeddings(inputs) {
    const codec = tokenizer(this.env.BOOK_PILOT_TOKENIZER_ROOT);
    const tokens = inputs.reduce((sum, input) => sum + codec.encode(input).length, 0);
    return this.ledger.request("embedding", { inputs: inputs.length, tokens, input_sha256: digest(inputs) }, async () => {
      const response = await this.fetcher(`${this.env.AZURE_OPENAI_ENDPOINT.replace(/\/$/, "")}/openai/deployments/${encodeURIComponent(this.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT)}/embeddings?api-version=2024-02-01`, {
        method: "POST", headers: { "Content-Type": "application/json", "api-key": this.env.AZURE_OPENAI_API_KEY },
        body: JSON.stringify({ input: inputs, dimensions: 1536 }), signal: AbortSignal.timeout(20000), cache: "no-store", redirect: "error"
      });
      requireThat(response.ok, `Pilot embedding failed with status ${response.status}`);
      const result = await response.json();
      requireThat(result.model === "text-embedding-3-small" && result.data?.length === inputs.length
        && result.usage?.prompt_tokens === tokens && new Set(result.data.map((item) => item.index)).size === inputs.length
        && result.data.every((item) => Number.isInteger(item.index) && item.index >= 0 && item.index < inputs.length
          && item.embedding.length === 1536 && item.embedding.every(Number.isFinite)), "Embedding model/vector/usage mismatch");
      this.ledger.state.embedding_usage_tokens = (this.ledger.state.embedding_usage_tokens ?? 0) + result.usage.prompt_tokens;
      this.ledger.save();
      return result.data.sort((a, b) => a.index - b.index).map((item) => item.embedding);
    });
  }
}
export async function publish(folder, manifest, ledger, cloud) {
  requireThat(ledger.state.phase === "new" && ledger.state.operations.length === 0, "Publication cannot be repeated; inspect receipts and reconcile or clean up");
  requireThat(!(await cloud.search("GET")), "Test Search index name already exists");
  requireThat(!(await cloud.blob("blob_read", () => cloud.container.exists())), "Test Blob container name already exists");
  await cloud.nativeContract();
  ledger.state.phase = "creating";
  ledger.state.claims.container = true;
  ledger.save();
  await cloud.blob("blob_write", () => cloud.container.create({
    metadata: { pilot_package: manifest.package_id, pilot_run: ledger.state.ownership_token }
  }));
  const policy = await cloud.blob("blob_read", () => cloud.container.getAccessPolicy());
  requireThat(!policy.blobPublicAccess, "Test container is not private");
  ledger.state.claims.index = true;
  ledger.save();
  await cloud.search("PUT", "", { ...manifest.provisioning_schema, description: cloud.marker() });
  for (const asset of manifest.assets) {
    const content = boundedAsset(folder, asset);
    await cloud.blob("blob_write", () => cloud.container.getBlockBlobClient(asset.path).uploadData(content, {
      conditions: { ifNoneMatch: "*" }, blobHTTPHeaders: { blobContentType: "image/jpeg", blobCacheControl: "private, no-store" }
    }));
  }
  const vectors = await cloud.embeddings(manifest.embedding_inputs.map((item) => item.text));
  const cache = { model: manifest.embedding_model, dimensions: 1536, input_hashes: manifest.embedding_inputs.map((item) => item.sha256), vectors };
  atomicJson(join(folder, "vectors.json"), cache);
  ledger.state.vectors_sha256 = digest(cache);
  ledger.save();
  const indexed = manifest.documents.map((record, index) => ({ ...record, text_vector: vectors[index], "@search.action": "upload" }));
  const result = await cloud.search("POST", "/docs/index", { value: indexed });
  requireThat(result.value?.length === indexed.length && new Set(result.value.map((item) => item.key)).size === indexed.length
    && result.value.every((item) => item.status === true && manifest.documents.some((record) => record.id === item.key)), "Indexing has partial or unexpected document results");
  ledger.state.phase = "published";
  ledger.save();
}
export async function verify(folder, manifest, ledger, cloud, sleep = (ms) => new Promise((done) => setTimeout(done, ms))) {
  requireThat(ledger.state.phase === "published", "Publication is incomplete");
  const schema = await cloud.search("GET");
  requireThat(schema?.description === cloud.marker() && schema.fields.find((field) => field.name === "text_vector")?.retrievable === true, "Search ownership or provisioning schema mismatch");
  const properties = await cloud.blob("blob_read", () => cloud.container.getProperties());
  const policy = await cloud.blob("blob_read", () => cloud.container.getAccessPolicy());
  requireThat(properties.metadata?.pilot_package === manifest.package_id
    && properties.metadata?.pilot_run === ledger.state.ownership_token && !policy.blobPublicAccess, "Blob ownership/access mismatch");
  const cache = readJson(join(folder, "vectors.json"));
  requireThat(digest(cache) === ledger.state.vectors_sha256 && cache.model === manifest.embedding_model && cache.dimensions === 1536
    && canonical(cache.input_hashes) === canonical(manifest.embedding_inputs.map((item) => item.sha256)), "Vector cache identity mismatch");
  let records;
  for (let attempt = 0; attempt < 4; attempt++) {
    const result = await cloud.search("POST", "/docs/search", { search: "*", top: 6, count: true });
    if (result?.["@odata.count"] === manifest.documents.length && result.value?.length === manifest.documents.length) { records = result.value; break; }
    if (attempt < 3) await sleep(1000 * (attempt + 1));
  }
  requireThat(records && new Set(records.map((record) => record.id)).size === manifest.documents.length, "Search keys/count not reconciled");
  for (const [index, document] of manifest.documents.entries()) {
    const actual = records.find((item) => item.id === document.id);
    requireThat(actual, "Search document missing");
    for (const [key, value] of Object.entries(document)) requireThat(canonical(actual[key]) === canonical(value), `Search ${key} readback mismatch`);
    requireThat(actual.text_vector?.length === 1536 && actual.text_vector.every((value, dimension) =>
      Number.isFinite(value) && Math.abs(value - Math.fround(cache.vectors[index][dimension])) <= Math.max(1e-8, Math.abs(value) * 1e-6)), "Stored vector readback mismatch");
  }
  for (const asset of manifest.assets) {
    const result = await cloud.blob("blob_read", async () => {
      const response = await cloud.container.getBlobClient(asset.path).download(0, asset.bytes + 1,
        { maxRetryRequests: 0, abortSignal: AbortSignal.timeout(20000) });
      requireThat(response.contentLength === asset.bytes && response.readableStreamBody, "Uploaded asset byte count differs");
      const chunks = [];
      let size = 0;
      for await (const chunk of response.readableStreamBody) {
        size += chunk.length;
        if (size > asset.bytes) { response.readableStreamBody.destroy(); throw new Error("Uploaded asset exceeds bound"); }
        chunks.push(Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    });
    requireThat(result.length === asset.bytes && sha(result) === asset.sha256, "Uploaded asset readback mismatch");
  }
  ledger.state.phase = "locking-schema";
  ledger.save();
  await cloud.search("PUT", "", { ...manifest.schema, description: cloud.marker() }, false, schema["@odata.etag"]);
  const finalSchema = await cloud.search("GET");
  requireThat(finalSchema?.description === cloud.marker() && finalSchema.fields.find((field) => field.name === "text_vector")?.retrievable === false, "Final vector access policy mismatch");
  requireThat(finalSchema.fields.length === manifest.schema.fields.length
    && finalSchema.vectorSearch.profiles.length === manifest.schema.vectorSearch.profiles.length
    && finalSchema.vectorSearch.algorithms.length === manifest.schema.vectorSearch.algorithms.length, "Unexpected final schema components");
  for (const field of manifest.schema.fields) {
    const actual = finalSchema.fields.find((item) => item.name === field.name);
    requireThat(actual && Object.entries(field).every(([key, value]) => canonical(actual[key]) === canonical(value)), "Final Search schema mismatch");
  }
  ledger.state.phase = "verified";
  ledger.save();
}
export function selectThreshold(calibration) {
  const valid = (value) => Number.isFinite(value) && value >= -1 && value <= 1;
  const positiveFloors = calibration.filter((item) => item.expected_id).map((item) =>
    item.records.slice(0, 3).find((record) => record.id === item.expected_id)?.cosine_similarity);
  requireThat(positiveFloors.length === 2 && positiveFloors.every(valid), "Calibration gold visual or cosine similarity missing");
  const floor = Math.min(...positiveFloors);
  const negatives = calibration.filter((item) => !item.expected_id).flatMap((item) => item.records.map((record) => record.cosine_similarity));
  requireThat(negatives.every((score) => score === null || valid(score)), "Invalid calibration cosine similarity");
  const ceiling = Math.max(-1, ...negatives.filter((score) => score !== null));
  requireThat(ceiling < floor, "Calibration cannot separate positives from no-match controls");
  return (ceiling + floor) / 2;
}
export async function evaluate(folder, manifest, ledger, cloud) {
  requireThat(ledger.state.phase === "verified", "Verified publication is required");
  requireThat(ledger.state.visual_relevance_method === visualRelevanceMethod, "A new cosine relevance run is required");
  requireThat(!existsSync(join(folder, "evaluation.json")), "Evaluation already exists; fixed checks must not be repeated");
  const { supplementSearchBody, visualCosineSimilarity, selectRelevantVisuals } = await runtimeContracts();
  const rows = [];
  let minimumCosine;
  const prompts = [...manifest.questions.prompts.filter((item) => item.split === "calibration"), ...manifest.questions.prompts.filter((item) => item.split === "check")];
  for (const prompt of prompts) {
    if (prompt.split === "check" && minimumCosine === undefined) {
      minimumCosine = selectThreshold(rows);
      ledger.state.min_cosine_similarity = minimumCosine;
      ledger.state.phase = "checking";
      ledger.save();
    }
    // Reserve the identity before querying: an uncertain outcome cannot be rerun as a new evaluation.
    requireThat(!(ledger.state.evaluation_attempts ?? []).includes(prompt.id), "Frozen prompt was already attempted");
    ledger.state.evaluation_attempts = [...(ledger.state.evaluation_attempts ?? []), prompt.id];
    ledger.save();
    const [vector] = await cloud.embeddings([`${prompt.question}\n${prompt.question}`]);
    const filter = `metadata_version eq '1' and metadata_status eq 'reviewed' and release_id eq '${manifest.release_id}' and source_sha256 eq '${manifest.source_sha256}' and book_id eq '${manifest.book_id}' and allowed_audience eq 'all_authenticated' and record_type eq 'visual' and review_status eq 'retrieval-approved'`;
    const result = await cloud.search("POST", "/docs/search", supplementSearchBody(
      `${prompt.question}\n${prompt.question}`, vector, filter, "visual"
    ));
    requireThat(Array.isArray(result?.value) && result.value.length <= manifest.documents.length
      && result.value.every((record) => manifest.documents.some((expected) => expected.id === record.id
        && Object.entries(expected).every(([key, value]) => canonical(record[key]) === canonical(value)))
        && Number.isFinite(record["@search.score"])), "Evaluation retrieved an unexpected record");
    const records = result.value.map((record) => ({
      id: record.id, "@search.score": record["@search.score"], cosine_similarity: visualCosineSimilarity(record)
    }));
    const displayed = minimumCosine === undefined ? [] : selectRelevantVisuals(result.value, minimumCosine).map((record) => record.id);
    rows.push({ ...prompt, records,
      displayed_ids: displayed, ...(minimumCosine !== undefined ? { passed: prompt.expected_id ? displayed.includes(prompt.expected_id) : displayed.length === 0 } : {}) });
    atomicJson(join(folder, "evaluation-progress.json"), {
      rows, visual_relevance_method: visualRelevanceMethod, min_cosine_similarity: minimumCosine ?? null
    });
  }
  requireThat(Number.isFinite(minimumCosine), "Cosine calibration is missing");
  const report = { package_id: manifest.package_id, visual_relevance_method: visualRelevanceMethod, min_cosine_similarity: minimumCosine, rows,
    fixed_checks_passed: rows.filter((item) => item.split === "check").every((item) => item.passed === true),
    app_test: "not_run", classification: "small engineering smoke, not whole-book or clinical acceptance" };
  atomicJson(join(folder, "evaluation.json"), report);
  ledger.state.phase = report.fixed_checks_passed ? "app-ready" : "checks-failed";
  ledger.save();
  return report;
}
export async function cleanup(folder, manifest, ledger, cloud) {
  const outcomes = {};
  const errors = [];
  try {
    const schema = await cloud.search("GET", "", undefined, true);
    if (schema) {
      requireThat(schema.description === cloud.marker(), "Refusing to delete an index not owned by this package");
      requireThat(ledger.state.claims.index === true, "Index was never claimed by this run");
      await cloud.search("DELETE", "", undefined, true, schema["@odata.etag"]);
    }
    requireThat(!(await cloud.search("GET", "", undefined, true)), "Test index still exists");
    outcomes.index = "absent";
  } catch (error) { errors.push(error); outcomes.index = "cleanup_failed"; }
  try {
    const exists = await cloud.blob("blob_read", () => cloud.container.exists(), true);
    if (exists) {
      const properties = await cloud.blob("blob_read", () => cloud.container.getProperties(), true);
      requireThat(properties.metadata?.pilot_package === manifest.package_id
        && properties.metadata?.pilot_run === ledger.state.ownership_token, "Refusing to delete a container not owned by this run");
      requireThat(ledger.state.claims.container === true, "Container was never claimed by this run");
      await cloud.blob("blob_write", () => cloud.container.delete({ conditions: { ifMatch: properties.etag } }), true);
    }
    requireThat(!(await cloud.blob("blob_read", () => cloud.container.exists(), true)), "Test container still exists");
    outcomes.container = "absent";
  } catch (error) { errors.push(error); outcomes.container = "cleanup_failed"; }
  atomicJson(join(folder, "cleanup.json"), { package_id: manifest.package_id, ...outcomes, soft_delete_retention_days: 7, retained_deleted_bytes_may_be_billed: true });
  ledger.state.phase = errors.length ? "cleanup-failed" : "cleaned";
  ledger.save();
  if (errors.length) throw new AggregateError(errors, "Test cleanup incomplete; inspect private receipts");
  return outcomes;
}
async function main() {
  requireThat(Number(process.versions.node.split(".")[0]) === 24, "Use Node.js 24");
  const [command, ...args] = process.argv.slice(2);
  requireThat(["dry-run", "publish", "verify", "evaluate", "cleanup"].includes(command), "Use dry-run, publish, verify, evaluate or cleanup");
  requireThat(args.length % 2 === 0, "Options require values");
  const options = Object.fromEntries(Array.from({ length: args.length / 2 }, (_, index) => {
    const name = args[index * 2];
    requireThat(["--package", "--tokenizer-root", "--approval"].includes(name), "Unknown option");
    return [name.slice(2), args[index * 2 + 1]];
  }));
  requireThat(options.package && options["tokenizer-root"], "--package and --tokenizer-root are required");
  const folder = resolve(options.package);
  const manifest = await loadPackage(folder, { verifyAssets: command !== "cleanup" });
  const measurements = measure(manifest, tokenizer(options["tokenizer-root"]));
  if (command === "dry-run") { console.log(JSON.stringify(measurements)); return; }
  requireThat(options.approval, "Cloud operations require a separate --approval file");
  const approval = readJson(resolve(options.approval));
  if (command !== "cleanup") validateApproval(approval, manifest, measurements);
  else requireThat(approval.package_id === manifest.package_id && approval.approved === true, "Cleanup requires this run's approval identity");
  const lock = join(folder, ".command.lock");
  const descriptor = openSync(lock, "wx");
  writeFileSync(descriptor, String(process.pid));
  try {
    const ledger = new Ledger(folder, manifest, measurements, approval);
    const cloud = new AzurePilot(manifest, ledger, { ...process.env, BOOK_PILOT_TOKENIZER_ROOT: options["tokenizer-root"] });
    try {
      const result = command === "publish" ? await publish(folder, manifest, ledger, cloud)
        : command === "verify" ? await verify(folder, manifest, ledger, cloud)
          : command === "evaluate" ? await evaluate(folder, manifest, ledger, cloud)
            : await cleanup(folder, manifest, ledger, cloud);
      if (command === "evaluate") requireThat(result.fixed_checks_passed, "Frozen retrieval checks failed; results are retained and cannot be retuned or repeated");
      console.log(JSON.stringify(result ?? { phase: ledger.state.phase, package_id: manifest.package_id }));
    } catch (error) {
      if (command !== "cleanup" && ledger.state.phase !== "new") {
        try { await cleanup(folder, manifest, ledger, cloud); }
        catch (cleanupError) { throw new AggregateError([error, cleanupError], "Pilot operation and cleanup failed; inspect private receipts"); }
      }
      throw error;
    }
  } finally { closeSync(descriptor); unlinkSync(lock); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(`${error.name}: ${error.message}`); process.exitCode = 1; });
}
