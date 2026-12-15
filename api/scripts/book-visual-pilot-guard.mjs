import { readFileSync, openSync, writeFileSync, closeSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import https from "node:https";
import http from "node:http";
import { syncBuiltinESMExports } from "node:module";
import { BlobServiceClient } from "@azure/storage-blob";
import { loadPackage, measure, tokenizer, validateApproval, Ledger, limits, targets, digest, visualRelevanceMethod } from "./book-visual-pilot.mjs";

function check(condition, message) { if (!condition) throw new Error(`Pilot guard: ${message}`); }
function localStorage(connection) {
  const url = new URL(BlobServiceClient.fromConnectionString(connection, { retryOptions: { maxTries: 1 } }).url);
  return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}
export function appEnvironment(manifest, state, env) {
  check(state.phase === "app-ready" && state.native_schema_sha256, "frozen checks/native contract must pass first");
  check(state.visual_relevance_method === visualRelevanceMethod && Number.isFinite(state.min_cosine_similarity)
    && state.min_cosine_similarity >= -1 && state.min_cosine_similarity <= 1, "cosine relevance calibration is required");
  check(env.ENABLE_BOOK_VISUALS === "true" && env.ENABLE_BOOK_OCR_EVIDENCE === "false"
    && env.ENABLE_WEB_SEARCH === "false" && !env.AZURE_SEARCH_SEMANTIC_CONFIGURATION, "only book visuals/native evidence are allowed");
  check(env.BOOK_SUPPLEMENT_INDEX === manifest.index_name && env.BOOK_ASSET_CONTAINER === manifest.container
    && env.BOOK_SUPPLEMENT_RELEASE === manifest.release_id && env.BOOK_SUPPLEMENT_SOURCE_SHA256 === manifest.source_sha256
    && env.BOOK_SUPPLEMENT_BOOK_ID === manifest.book_id && env.BOOK_VISUAL_MIN_SCORE === undefined
    && typeof env.BOOK_VISUAL_MIN_COSINE_SIMILARITY === "string" && env.BOOK_VISUAL_MIN_COSINE_SIMILARITY.trim()
    && Number(env.BOOK_VISUAL_MIN_COSINE_SIMILARITY) === state.min_cosine_similarity, "staged application binding differs");
  check(new URL(env.AZURE_SEARCH_ENDPOINT).href === targets.search_endpoint
    && new URL(env.AZURE_OPENAI_ENDPOINT).href === targets.openai_endpoint
    && env.AZURE_OPENAI_CHAT_DEPLOYMENT === targets.chat_deployment
    && env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT === targets.embedding_deployment
    && env.AZURE_SEARCH_INDEX === targets.native_index, "model/Search targets differ");
  check(localStorage(env.AzureWebJobsStorage)
    && (!env.ANALYTICS_STORAGE_CONNECTION_STRING || localStorage(env.ANALYTICS_STORAGE_CONNECTION_STRING))
    && !env.WEBPUBSUB_CONNECTION_STRING && !env.COSMOS_CONNECTION_STRING,
  "chat/analytics must use the local emulator, not existing cloud history");
  const service = BlobServiceClient.fromConnectionString(env.BOOK_ASSET_CONNECTION_STRING, { retryOptions: { maxTries: 1 } });
  check(new URL(service.url).origin === targets.blob_origin, "asset account differs");
}
async function providerUsage(response, entry, ledger) {
  try {
    let text = "";
    for await (const chunk of response.body) {
      text += Buffer.from(chunk).toString("utf8");
      check(Buffer.byteLength(text) <= 8388608, "provider telemetry response exceeds bound");
    }
    const records = response.headers.get("content-type")?.includes("text/event-stream")
      ? text.split(/\r?\n/).filter((line) => line.startsWith("data: ") && line !== "data: [DONE]").map((line) => JSON.parse(line.slice(6)))
      : [JSON.parse(text)];
    for (const record of records) {
      const payload = record.type === "response.completed" ? record.response : record;
      if (payload?.usage) entry.provider_usage = {
        input_tokens: payload.usage.input_tokens ?? payload.usage.prompt_tokens,
        output_tokens: payload.usage.output_tokens ?? 0,
        ...(payload.model ? { model: payload.model } : {})
      };
    }
    if (!entry.provider_usage) entry.usage_unavailable = true;
    ledger.save();
  } catch (error) {
    entry.usage_collection_error = error instanceof Error ? error.name : "unknown";
    ledger.save();
    console.error("Pilot provider usage collection failed; inspect run receipt");
  }
}
export function guardedFetch(ledger, manifest, codec, delegate) {
  const pending = new Set();
  const fetcher = async (input, init) => {
    validateApproval(ledger.approval, manifest, ledger.measurements);
    check(["app-ready", "app-running"].includes(ledger.state.phase), "application test is not active");
    const request = new Request(input, { ...init, redirect: "error" });
    const url = new URL(request.url);
    if (["www.googleapis.com", "oauth2.googleapis.com"].includes(url.hostname)) {
      check(request.method === "GET", "Google certificate reads only");
      return delegate(request);
    }
    check(request.method === "POST", "only approved model/search POSTs are allowed");
    const serialized = await request.clone().text();
    check(Buffer.byteLength(serialized) <= limits.chat_input_bytes, "outbound request too large");
    const body = JSON.parse(serialized);
    let kind;
    const detail = { target: url.pathname, body_sha256: digest(body) };
    if (url.origin === new URL(targets.openai_endpoint).origin && url.pathname === "/openai/v1/responses") {
      check(body.model === targets.chat_deployment && body.store === false && !body.tools && !body.previous_response_id, "unexpected model, web tool or provider history");
      const role = body.text?.format?.name === "medical_retrieval_plan" ? "planner" : "answer";
      check(!ledger.state[`${role}_attempted`] && (role === "planner" || ledger.state.planner_attempted), "model retry or additional answer blocked");
      check(body.max_output_tokens === (role === "planner" ? 2400 : 4800), "model output bound differs");
      if (role === "planner") {
        const prompt = JSON.parse(body.input);
        check(prompt.currentQuestion === manifest.questions.app_question && prompt.recentConversation?.length === 0, "use the one frozen app question in a new chat");
      } else check(body.stream === true && body.input.includes(manifest.questions.app_question), "answer question differs");
      const bytes = Buffer.byteLength(serialized);
      check((ledger.state.chat_input_bytes ?? 0) + bytes <= limits.chat_input_bytes, "combined model input bound exhausted");
      check((ledger.state.chat_output_tokens_reserved ?? 0) + body.max_output_tokens <= limits.chat_output_tokens, "combined model output bound exhausted");
      ledger.state.chat_input_bytes = (ledger.state.chat_input_bytes ?? 0) + bytes;
      ledger.state.chat_output_tokens_reserved = (ledger.state.chat_output_tokens_reserved ?? 0) + body.max_output_tokens;
      ledger.state[`${role}_attempted`] = true;
      detail.role = role;
      kind = "chat_requests";
    } else if (url.origin === new URL(targets.openai_endpoint).origin
      && url.pathname === `/openai/deployments/${targets.embedding_deployment}/embeddings`) {
      check(typeof body.input === "string" && body.dimensions === 1536 && !ledger.state.app_embedding_attempted, "additional or incompatible app embedding blocked");
      const tokens = codec.encode(body.input).length;
      check(tokens <= ledger.measurements.app_embedding_token_reservation, "app embedding token bound exceeded");
      ledger.state.app_embedding_attempted = true;
      Object.assign(detail, { inputs: 1, tokens });
      kind = "embedding";
    } else if (url.origin === new URL(targets.search_endpoint).origin) {
      const native = url.pathname === `/indexes/${targets.native_index}/docs/search`;
      check(native || url.pathname === `/indexes/${manifest.index_name}/docs/search`, "unapproved Search index");
      check(body.queryType !== "semantic" && !body.semanticConfiguration, "semantic ranker was not approved");
      if (body.search !== "*") {
        check(body.vectorQueries?.length === 1 && body.top <= (native ? 50 : 12), "unexpected Search fan-out");
        if (native) {
          check(body.vectorQueries[0].kind === "text"
            && codec.encode(body.vectorQueries[0].text).length <= ledger.measurements.native_vectorizer_token_reservation, "native vectorizer input exceeds bound");
        } else check(body.vectorQueries[0].kind === "vector" && body.vectorQueries[0].fields === "text_vector"
          && body.vectorQueries[0].weight === undefined && body.debug === "vector", "supplement query requires one cosine debug signal");
        ledger.reserve(native ? "native_search" : "supplement_search");
      } else check(!native && body.top === 1 && !body.vectorQueries, "asset lookups only");
      kind = "search_read";
    } else throw new Error("Pilot guard: outbound fetch target is not approved");
    ledger.state.phase = "app-running";
    const entry = ledger.reserve(kind, detail);
    try {
      const response = await delegate(request);
      entry.http_status = response.status;
      entry.status = response.ok ? "succeeded" : "uncertain";
      if (kind === "search_read") ledger.searchUsage(response);
      if (kind === "chat_requests" || kind === "embedding") {
        const task = providerUsage(response.clone(), entry, ledger);
        pending.add(task);
        void task.finally(() => pending.delete(task));
      }
      ledger.save();
      return response;
    } catch (error) {
      entry.status = "uncertain";
      entry.error_type = error instanceof Error ? error.name : "unknown";
      ledger.save();
      throw error;
    }
  };
  return { fetch: fetcher, drain: () => Promise.all(pending) };
}
function nativeUrl(args) {
  const first = args[0];
  if (typeof first === "string" || first instanceof URL) return { url: new URL(first), method: args[1]?.method ?? "GET" };
  return { url: new URL(`${first.protocol ?? "https:"}//${first.hostname ?? first.host}${first.port ? `:${first.port}` : ""}${first.path ?? "/"}`), method: first.method ?? "GET" };
}
function guardNative(module, ledger, manifest) {
  const original = module.request;
  module.request = function (...args) {
    const { url, method } = nativeUrl(args);
    if (["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return original.apply(this, args);
    if (["www.googleapis.com", "oauth2.googleapis.com"].includes(url.hostname) && method === "GET") return original.apply(this, args);
    check(url.origin === targets.blob_origin && ["GET", "HEAD"].includes(method)
      && url.pathname.startsWith(`/${manifest.container}/${manifest.release_id}/`)
      && manifest.assets.some((asset) => url.pathname === `/${manifest.container}/${asset.path}`), "unapproved native HTTP request");
    validateApproval(ledger.approval, manifest, ledger.measurements);
    const entry = ledger.reserve("blob_read", { method, asset_path_sha256: digest(url.pathname) });
    const request = original.apply(this, args);
    request.once("response", (response) => {
      entry.status = response.statusCode === 200 || response.statusCode === 206 ? "succeeded" : "uncertain";
      entry.http_status = response.statusCode;
      ledger.save();
    });
    request.once("error", (error) => { entry.status = "uncertain"; entry.error_type = error.name; ledger.save(); });
    return request;
  };
}
export function installNativeGuards(ledger, manifest) {
  const originalHttp = http.request, originalHttps = https.request;
  guardNative(https, ledger, manifest);
  guardNative(http, ledger, manifest);
  syncBuiltinESMExports();
  return () => { http.request = originalHttp; https.request = originalHttps; syncBuiltinESMExports(); };
}
async function install() {
  check(Number(process.versions.node.split(".")[0]) === 24, "Node.js 24 required");
  const folder = process.env.BOOK_PILOT_PACKAGE;
  const manifest = await loadPackage(folder);
  const codec = tokenizer(process.env.BOOK_PILOT_TOKENIZER_ROOT);
  const measurements = measure(manifest, codec);
  const approval = JSON.parse(readFileSync(process.env.BOOK_PILOT_APPROVAL, "utf8"));
  validateApproval(approval, manifest, measurements);
  const lock = join(folder, ".command.lock");
  const descriptor = openSync(lock, "wx");
  writeFileSync(descriptor, String(process.pid));
  process.once("exit", () => { closeSync(descriptor); unlinkSync(lock); });
  const ledger = new Ledger(folder, manifest, measurements, approval);
  appEnvironment(manifest, ledger.state, process.env);
  check(!ledger.state.app_guard, "guard startup already recorded; do not restart this app attempt");
  const guarded = guardedFetch(ledger, manifest, codec, globalThis.fetch);
  globalThis.fetch = guarded.fetch;
  installNativeGuards(ledger, manifest);
  const original = BlobServiceClient.fromConnectionString;
  BlobServiceClient.fromConnectionString = function (connection, options) {
    const service = original.call(this, connection, { ...options, retryOptions: { maxTries: 1, tryTimeoutInMs: 15000 } });
    const getContainer = service.getContainerClient.bind(service);
    service.getContainerClient = function (name) {
      const container = getContainer(name);
      const getBlob = container.getBlockBlobClient.bind(container);
      container.getBlockBlobClient = function (path) {
        const blob = getBlob(path);
        const download = blob.download.bind(blob);
        blob.download = (offset, count, opts) => download(offset, count, { ...opts, maxRetryRequests: 0 });
        return blob;
      };
      return container;
    };
    return service;
  };
  ledger.state.app_guard = {
    worker_pid: process.pid, package_id: manifest.package_id,
    visual_relevance_method: visualRelevanceMethod,
    min_cosine_similarity: ledger.state.min_cosine_similarity,
    ready_at: new Date().toISOString()
  };
  ledger.save();
  console.log("Private Khanna test transport guard active; no model/search requests have been sent.");
}
if (process.env.BOOK_PILOT_PACKAGE) await install();
