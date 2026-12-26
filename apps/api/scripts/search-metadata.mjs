import { BlobServiceClient, StorageSharedKeyCredential } from "@azure/storage-blob";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile, unlink } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { bookCatalog, bookMetadata, indexedMetadata } from "../src/server/book-catalog.ts";
import { blobMetadata, buildMetadataDefinitions, exactKeyBatches, metadataFieldNames, metadataMerge, mergeMetadataBatches } from "./metadata-model.ts";

const modes = new Set(["dry-run", "apply", "resume", "verify", "rollback"]);
const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log("node --env-file=.env scripts/search-metadata.mjs [--dry-run|--apply|--resume|--verify|--rollback] --indexer NAME --account NAME --container NAME [--backup ABSOLUTE_PATH_OUTSIDE_REPO]\nUses existing Search settings and AZURE_STORAGE_ACCOUNT_KEY. No indexer run, reset, embedding or model evaluation is performed.");
  process.exit(0);
}
const options = {};
let mode = "dry-run";
let selectedMode = false;
for (let offset = 0; offset < args.length; offset++) {
  const name = args[offset].replace(/^--/, "");
  if (modes.has(name)) {
    if (selectedMode) throw new Error("Choose exactly one migration mode.");
    mode = name; selectedMode = true;
  } else if (["indexer", "account", "container", "backup"].includes(name) && args[offset + 1] && !args[offset + 1].startsWith("--")) options[name] = args[++offset];
  else throw new Error(`Unknown or incomplete option: ${args[offset]}`);
}
if (Number(process.versions.node.split(".")[0]) !== 24) throw new Error("Use Node.js 24 for the metadata CLI.");
for (const name of ["AZURE_SEARCH_ENDPOINT", "AZURE_SEARCH_API_KEY", "AZURE_SEARCH_INDEX", "AZURE_SEARCH_API_VERSION", "AZURE_STORAGE_ACCOUNT_KEY"]) {
  if (!process.env[name]) throw new Error(`Missing ${name}.`);
}
if (!options.indexer || !/^[a-z0-9][a-z0-9_-]*$/.test(options.indexer) || !/^[a-z0-9]{3,24}$/.test(options.account ?? "") || !/^[a-z0-9-]{3,63}$/.test(options.container ?? "")) throw new Error("Supply the existing --indexer, --account and --container names.");
if (mode !== "dry-run" && (!options.backup || !isAbsolute(options.backup))) throw new Error("An absolute --backup path outside the repository is required.");
const repository = fileURLToPath(new URL("../../..", import.meta.url));
const backupPath = options.backup && resolve(options.backup);
if (backupPath) {
  const path = relative(repository, backupPath);
  if (!path.startsWith(`..${sep}`) && !isAbsolute(path)) throw new Error("Keep migration backups outside the repository and deployment package.");
}
const endpoint = process.env.AZURE_SEARCH_ENDPOINT.replace(/\/$/, "");
if (new URL(endpoint).protocol !== "https:" || !new URL(endpoint).hostname.endsWith(".search.windows.net")) throw new Error("Expected an HTTPS Azure Search endpoint.");
const indexName = process.env.AZURE_SEARCH_INDEX;
const indexPath = `indexes/${encodeURIComponent(indexName)}`;
const catalogue = bookCatalog.map(indexedMetadata);
const client = new BlobServiceClient(`https://${options.account}.blob.core.windows.net`, new StorageSharedKeyCredential(options.account, process.env.AZURE_STORAGE_ACCOUNT_KEY), { retryOptions: { maxTries: 1, tryTimeoutInMs: 30000 } }).getContainerClient(options.container);

async function searchApi(method, path, body, etag) {
  const response = await fetch(`${endpoint}/${path}?api-version=${encodeURIComponent(process.env.AZURE_SEARCH_API_VERSION)}`, {
    method, headers: { "api-key": process.env.AZURE_SEARCH_API_KEY, ...(body ? { "Content-Type": "application/json" } : {}), ...(etag ? { "If-Match": etag } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) {
    let detail = await response.text();
    for (const secret of [process.env.AZURE_SEARCH_API_KEY, process.env.AZURE_OPENAI_API_KEY, process.env.AZURE_STORAGE_ACCOUNT_KEY].filter(Boolean)) detail = detail.split(secret).join("[redacted]");
    if (detail.length > 1200) detail = `${detail.slice(0, 200)} ... ${detail.slice(-900)}`;
    throw new Error(`Search ${method} ${path.split("/")[0]} failed: HTTP ${response.status}. ${detail}`);
  }
  return response.status === 204 ? undefined : response.json();
}

function sanitize(value) {
  if (Array.isArray(value)) return value.map(sanitize);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, /^(?:apiKey|key|connectionString)$/i.test(key) && typeof item === "string" && item ? "<redacted>" : sanitize(item)]));
  return value;
}

function authenticatedDefinition(value) {
  const visit = (item) => {
    if (Array.isArray(item)) return item.map(visit);
    if (!item || typeof item !== "object") return item;
    const result = Object.fromEntries(Object.entries(item).filter(([key]) => key !== "@odata.etag" && key !== "@odata.context").map(([key, content]) => [key, visit(content)]));
    if (result.apiKey === "<redacted>") {
      if (result.resourceUri?.replace(/\/$/, "") !== process.env.AZURE_OPENAI_ENDPOINT?.replace(/\/$/, "") || !process.env.AZURE_OPENAI_API_KEY) throw new Error("Cannot preserve a redacted provider credential: the configured OpenAI resource/key must match the existing vectorizer and embedding skill.");
      result.apiKey = process.env.AZURE_OPENAI_API_KEY;
    }
    if (result.key === "<redacted>" || result.connectionString === "<redacted>") throw new Error("An unsupported redacted credential prevents safe definition updates.");
    return result;
  };
  return visit(value);
}

async function currentDefinitions() {
  const indexer = await searchApi("GET", `indexers/${encodeURIComponent(options.indexer)}`);
  if (indexer.targetIndexName !== indexName || indexer.schedule || indexer.cache || indexer.disabled) throw new Error("This metadata-only migration requires the expected enabled, on-demand indexer with no schedule/cache. Do not reset or run it.");
  const status = await searchApi("GET", `indexers/${encodeURIComponent(options.indexer)}/status`);
  if (status.lastResult?.status === "inProgress") throw new Error("Wait for the current indexer run to finish before migration.");
  const source = await searchApi("GET", `datasources/${encodeURIComponent(indexer.dataSourceName)}`);
  if (source.type !== "azureblob" || source.container?.name !== options.container) throw new Error("The indexer's blob container does not match the requested migration.");
  const skillsetPath = `skillsets/${encodeURIComponent(indexer.skillsetName)}`;
  const index = await searchApi("GET", indexPath);
  const skillset = await searchApi("GET", skillsetPath);
  return { index, skillset, indexer, skillsetPath, status };
}

async function scanChunks(index, knownChunks) {
  const available = new Set(index.fields.map((field) => field.name));
  const select = ["chunk_id", "parent_id", "title", ...metadataFieldNames.filter((name) => available.has(name))].join(",");
  const chunks = [];
  if (knownChunks) {
    const key = index.fields.find((field) => field.name === "chunk_id");
    if (!key?.searchable || key.analyzer !== "keyword") throw new Error("Exact-key verification requires the existing searchable keyword-analyzed chunk key.");
    const total = await searchApi("POST", `${indexPath}/docs/search`, { search: "*", top: 0, count: true });
    if (total["@odata.count"] !== knownChunks.length) throw new Error("Global chunk count changed since backup; stop concurrent ingestion.");
    const batches = exactKeyBatches(knownChunks.map((chunk) => chunk.chunk_id));
    console.log(JSON.stringify({ phase: "reading-exact-keys", chunks: knownChunks.length, batches: batches.length }));
    for (const [offset, batch] of batches.entries()) {
      const expected = new Set(batch.keys);
      const page = await searchApi("POST", `${indexPath}/docs/search`, { search: batch.query, queryType: "full", searchFields: "chunk_id", top: batch.keys.length, count: true, select });
      if (page["@odata.count"] !== batch.keys.length || page.value?.length !== batch.keys.length || new Set(page.value.map((chunk) => chunk.chunk_id)).size !== batch.keys.length || page.value.some((chunk) => !expected.has(chunk.chunk_id))) throw new Error("Exact-key verification omitted or replaced existing chunks; stop concurrent ingestion.");
      chunks.push(...page.value);
      if ((offset + 1) % 25 === 0) console.log(JSON.stringify({ phase: "reading-exact-keys", read: chunks.length, total: knownChunks.length }));
    }
    return chunks;
  }
  let count;
  const sessionId = randomUUID();
  do {
    if (chunks.length > 99000) throw new Error("This bounded migration supports fewer than 100,000 chunks; use partitioned scanning for a larger corpus.");
    const page = await searchApi("POST", `${indexPath}/docs/search`, { search: "*", queryType: "simple", top: 1000, skip: chunks.length, count: true, select, sessionId });
    count ??= page["@odata.count"];
    if (!Number.isInteger(count) || count === 0 || !Array.isArray(page.value) || !page.value.length) throw new Error("Index inventory is empty or incomplete.");
    chunks.push(...page.value);
    if (page["@odata.count"] !== count) throw new Error("Chunk count changed during inventory; stop concurrent ingestion.");
  } while (chunks.length < count);
  if (chunks.length !== count || new Set(chunks.map((chunk) => chunk.chunk_id)).size !== count) throw new Error("Chunk pagination repeated or omitted keys; no backfill may proceed.");
  return chunks;
}

async function blobInventory() {
  const blobs = [];
  for await (const item of client.listBlobsFlat()) {
    if (!/\.pdf$/i.test(item.name)) continue;
    const book = bookMetadata(item.name);
    if (!book) throw new Error(`Review and catalogue this PDF before migration: ${item.name}`);
    const properties = await client.getBlobClient(item.name).getProperties();
    blobs.push({ name: item.name, bookId: book.bookId, metadata: properties.metadata ?? {}, etag: properties.etag, contentLength: properties.contentLength, contentMD5: properties.contentMD5 ? Buffer.from(properties.contentMD5).toString("base64") : null });
  }
  if (blobs.length !== bookCatalog.length || new Set(blobs.map((blob) => blob.bookId)).size !== bookCatalog.length) throw new Error("The PDF inventory does not exactly match the reviewed catalogue.");
  return blobs;
}

function metadataFor(chunk) {
  const book = bookMetadata(chunk.title);
  if (!book) throw new Error(`Indexed title is not in the reviewed catalogue: ${chunk.title}`);
  return indexedMetadata(book);
}
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
async function sampleContent(chunkId) {
  const response = await fetch(`${endpoint}/${indexPath}/docs/${encodeURIComponent(chunkId)}?api-version=${encodeURIComponent(process.env.AZURE_SEARCH_API_VERSION)}&$select=chunk_id,parent_id,title,chunk,text_vector`, { headers: { "api-key": process.env.AZURE_SEARCH_API_KEY }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Content/vector integrity lookup failed: HTTP ${response.status}.`);
  const document = await response.json();
  if (!Array.isArray(document.text_vector) || document.text_vector.length !== 1536) throw new Error("An existing sampled chunk has no 1536-dimensional embedding; stop before changing metadata.");
  return hash([document.chunk_id, document.parent_id, document.title, document.chunk, document.text_vector]);
}

async function atomicSave(path, value) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try { await writeFile(temporary, JSON.stringify(value), { flag: "wx", mode: 0o600 }); await rename(temporary, path); }
  finally { await unlink(temporary).catch((error) => { if (error.code !== "ENOENT") throw error; }); }
}

async function execute() {
  const current = await currentDefinitions();
  const definitions = buildMetadataDefinitions(current.index, current.skillset, catalogue, current.indexer);
  authenticatedDefinition(definitions.index); authenticatedDefinition(definitions.skillset);
  let snapshot;
  let state = { blobs: {} };
  if (["resume", "verify", "rollback"].includes(mode)) {
    snapshot = JSON.parse(await readFile(backupPath, "utf8"));
    if (snapshot.endpoint !== endpoint || snapshot.indexName !== indexName || snapshot.indexerName !== options.indexer || snapshot.account !== options.account || snapshot.container !== options.container) throw new Error("Backup belongs to a different migration target.");
    if (!isDeepStrictEqual(snapshot.catalogue, catalogue)) throw new Error("The reviewed catalogue changed since this backup; finish or roll back with the original revision first.");
    state = JSON.parse(await readFile(`${backupPath}.state.json`, "utf8"));
  } else {
    const chunks = await scanChunks(current.index);
    for (const chunk of chunks) metadataFor(chunk);
    const blobs = await blobInventory();
    const sampleIds = [...new Map(chunks.map((chunk) => [metadataFor(chunk).book_id, chunk.chunk_id])).values()];
    const samples = [];
    for (const chunkId of sampleIds) samples.push({ chunkId, hash: await sampleContent(chunkId) });
    snapshot = { format: 1, endpoint, indexName, indexerName: options.indexer, account: options.account, container: options.container, catalogue, index: sanitize(current.index), skillset: sanitize(current.skillset), indexer: sanitize(current.indexer), chunks, blobs, samples };
    console.log(JSON.stringify({ mode, pdfs: blobs.length, chunks: chunks.length, indexedBooks: samples.length, sampledVectorDimensions: 1536, perBookChunks: Object.fromEntries(catalogue.map((book) => [book.book_id, chunks.filter((chunk) => metadataFor(chunk).book_id === book.book_id).length])) }));
    if (mode === "dry-run") return;
    await mkdir(dirname(backupPath), { recursive: true });
    await writeFile(backupPath, JSON.stringify(snapshot), { flag: "wx", mode: 0o600 });
    await atomicSave(`${backupPath}.state.json`, state);
  }

  const saveState = () => atomicSave(`${backupPath}.state.json`, state);
  state.indexerLastRun ??= current.status.lastResult?.endTime;
  if (mode !== "verify") await saveState();
  const writeChunks = (documents) => mergeMetadataBatches(documents, (value) => searchApi("POST", `${indexPath}/docs/index`, { value }));
  const updateIndexer = async (transform) => {
    // Updating a referenced skillset/index can advance the indexer's ETag too.
    const latest = await searchApi("GET", `indexers/${encodeURIComponent(options.indexer)}`);
    if (latest.targetIndexName !== indexName || latest.skillsetName !== current.indexer.skillsetName || latest.dataSourceName !== current.indexer.dataSourceName || latest.schedule || latest.cache || latest.disabled) throw new Error("Indexer configuration changed concurrently; stop before changing its mappings.");
    return searchApi("PUT", `indexers/${encodeURIComponent(options.indexer)}`, authenticatedDefinition(transform(latest)), latest["@odata.etag"]);
  };
  const equalMetadata = (chunk, expected) => metadataFieldNames.every((name) => isDeepStrictEqual(chunk[name] ?? (name === "specialties" || name === "keywords" ? [] : null), expected[name] ?? (name === "specialties" || name === "keywords" ? [] : null)));

  async function verify(rollback = false) {
    const live = await currentDefinitions();
    if (state.indexerLastRun && live.status.lastResult?.endTime !== state.indexerLastRun) throw new Error("The existing indexer ran during migration; inspect concurrent ingestion before proceeding.");
    if (!rollback) {
      const checked = buildMetadataDefinitions(live.index, live.skillset, catalogue, live.indexer);
      if (checked.indexer.fieldMappings.length !== live.indexer.fieldMappings?.length || checked.skillset.indexProjections.selectors[0].mappings.length !== live.skillset.indexProjections.selectors[0].mappings.length) throw new Error("Future-ingestion metadata mappings are incomplete.");
    }
    const chunks = await scanChunks(live.index, snapshot.chunks);
    const before = new Map(snapshot.chunks.map((chunk) => [chunk.chunk_id, chunk]));
    if (chunks.length !== before.size || chunks.some((chunk) => !before.has(chunk.chunk_id))) throw new Error("Chunk keys/count changed during migration.");
    if (chunks.some((chunk) => chunk.title !== before.get(chunk.chunk_id).title || chunk.parent_id !== before.get(chunk.chunk_id).parent_id)) throw new Error("A chunk's source identity changed during migration.");
    if (chunks.some((chunk) => !equalMetadata(chunk, rollback ? before.get(chunk.chunk_id) : metadataFor(chunk)))) throw new Error("Chunk metadata coverage is incomplete; use --resume or --verify with this backup.");
    for (const sample of snapshot.samples) if (await sampleContent(sample.chunkId) !== sample.hash) throw new Error("A sampled vector, text, key or title changed; stop and inspect before proceeding.");
    for (const original of snapshot.blobs) {
      const properties = await client.getBlobClient(original.name).getProperties();
      const expected = rollback ? original.metadata : { ...original.metadata, ...blobMetadata(catalogue.find((entry) => entry.book_id === original.bookId)) };
      if (!isDeepStrictEqual(properties.metadata ?? {}, expected) || properties.contentLength !== original.contentLength || (properties.contentMD5 ? Buffer.from(properties.contentMD5).toString("base64") : null) !== original.contentMD5) throw new Error("Blob metadata or content properties failed integrity verification.");
    }
    return { chunks: chunks.length, metadataCoverage: rollback ? "restored" : "100%", sampledContentAndVectorsUnchanged: snapshot.samples.length, pdfs: snapshot.blobs.length, indexerRun: false, modelEvaluations: 0 };
  }

  if (mode === "verify") { console.log(JSON.stringify(await verify())); return; }
  if (mode === "rollback") {
    const chunks = await scanChunks(current.index, snapshot.chunks);
    const ids = new Set(snapshot.chunks.map((chunk) => chunk.chunk_id));
    if (chunks.length !== ids.size || chunks.some((chunk) => !ids.has(chunk.chunk_id))) throw new Error("Cannot roll back over concurrent ingestion; reconcile changed chunk IDs first.");
    for (const original of snapshot.blobs) {
      const blob = client.getBlobClient(original.name);
      const properties = await blob.getProperties();
      if (isDeepStrictEqual(properties.metadata ?? {}, original.metadata)) continue;
      if (properties.etag !== state.blobs[original.name]) throw new Error("Blob changed after migration; refuse to overwrite concurrent edits during rollback.");
      await blob.setMetadata(original.metadata, { conditions: { ifMatch: properties.etag } });
    }
    await writeChunks(snapshot.chunks.map((chunk) => metadataMerge(chunk.chunk_id, chunk)));
    const originalProfiles = snapshot.index.scoringProfiles ?? [];
    const restoredIndex = { ...current.index, scoringProfiles: [...(current.index.scoringProfiles ?? []).filter((profile) => profile.name !== "medical-metadata"), ...originalProfiles.filter((profile) => profile.name === "medical-metadata")] };
    const restoredSkillset = { ...current.skillset, indexProjections: { ...current.skillset.indexProjections, selectors: current.skillset.indexProjections.selectors.map((selector) => {
      if (selector.targetIndexName !== indexName) return selector;
      const originalSelector = snapshot.skillset.indexProjections.selectors.find((item) => item.targetIndexName === indexName);
      return { ...selector, mappings: [...selector.mappings.filter((mapping) => !metadataFieldNames.includes(mapping.name)), ...originalSelector.mappings.filter((mapping) => metadataFieldNames.includes(mapping.name))] };
    }) } };
    await searchApi("PUT", current.skillsetPath, authenticatedDefinition(restoredSkillset), current.skillset["@odata.etag"]);
    await updateIndexer((latest) => ({ ...latest, fieldMappings: [...(latest.fieldMappings ?? []).filter((mapping) => !metadataFieldNames.includes(mapping.targetFieldName)), ...(snapshot.indexer.fieldMappings ?? []).filter((mapping) => metadataFieldNames.includes(mapping.targetFieldName))] }));
    await searchApi("PUT", indexPath, authenticatedDefinition(restoredIndex), current.index["@odata.etag"]);
    state.phase = "rolled-back"; await saveState();
    await delay(3000);
    console.log(JSON.stringify(await verify(true)));
    return;
  }

  await searchApi("PUT", indexPath, authenticatedDefinition(definitions.index), current.index["@odata.etag"]);
  state.phase = "index-updated"; await saveState();
  await searchApi("PUT", current.skillsetPath, authenticatedDefinition(definitions.skillset), current.skillset["@odata.etag"]);
  state.phase = "projection-updated"; await saveState();
  await updateIndexer((latest) => buildMetadataDefinitions(definitions.index, definitions.skillset, catalogue, latest).indexer);
  state.phase = "indexer-mappings-updated"; await saveState();
  for (const original of snapshot.blobs) {
    const expected = { ...original.metadata, ...blobMetadata(catalogue.find((entry) => entry.book_id === original.bookId)) };
    const blob = client.getBlobClient(original.name);
    const properties = await blob.getProperties();
    if (isDeepStrictEqual(properties.metadata ?? {}, expected)) {
      if (state.blobs[original.name] && properties.etag !== state.blobs[original.name]) throw new Error("Blob changed after metadata update; refuse to resume over concurrent changes.");
      state.blobs[original.name] = properties.etag;
    } else {
      if (properties.etag !== original.etag || !isDeepStrictEqual(properties.metadata ?? {}, original.metadata)) throw new Error("Blob changed since backup; refuse to overwrite concurrent content or metadata.");
      const result = await blob.setMetadata(expected, { conditions: { ifMatch: original.etag } });
      state.blobs[original.name] = result.etag;
    }
    await saveState();
  }
  state.phase = "blobs-updated"; await saveState();
  const chunks = await scanChunks(definitions.index, snapshot.chunks);
  const ids = new Set(snapshot.chunks.map((chunk) => chunk.chunk_id));
  if (chunks.length !== ids.size || chunks.some((chunk) => !ids.has(chunk.chunk_id))) throw new Error("Concurrent ingestion changed chunk IDs; stop before merging metadata.");
  const pending = chunks.filter((chunk) => !equalMetadata(chunk, metadataFor(chunk))).map((chunk) => metadataMerge(chunk.chunk_id, metadataFor(chunk)));
  console.log(JSON.stringify({ phase: "merging-metadata-only", pending: pending.length, total: chunks.length }));
  await writeChunks(pending);
  state.phase = "chunks-updated"; await saveState();
  await delay(3000);
  const result = await verify();
  state.phase = "verified"; state.verification = result; await saveState();
  console.log(JSON.stringify({ ...result, mergedChunks: pending.length, backup: backupPath }));
}

try { await execute(); }
catch (error) {
  if (error.name === "RestError") console.error(`Blob administration failed: ${error.code ?? "unknown"}, HTTP ${error.statusCode ?? "unknown"}.`);
  else console.error(error.message);
  if (backupPath) console.error("Migration stopped. Preserve the backup and state files; inspect the failure before --resume or --rollback. No indexer reset/run or inference fallback was performed.");
  process.exitCode = 1;
}
