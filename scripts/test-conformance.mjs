import { execFileSync, spawn } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { stopChild } from "../apps/api/scripts/process.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const API_DIR = join(ROOT, "apps", "api");
const WEB_CLIENT_ID = "1111111111-web.apps.googleusercontent.com";
const MOBILE_CLIENT_ID = "2222222222-mobile.apps.googleusercontent.com";
const KEY_ID = "conformance-key-1";
const ALLOWED_ORIGIN = "http://127.0.0.1:3201";

async function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function createSelfSignedCert(dir) {
  const confPath = join(dir, "openssl.cnf");
  const keyPath = join(dir, "tls-key.pem");
  const certPath = join(dir, "tls-cert.pem");
  const conf = [
    "[req]",
    "distinguished_name = dn",
    "x509_extensions = v3_ext",
    "prompt = no",
    "[dn]",
    "CN = 127.0.0.1",
    "[v3_ext]",
    "basicConstraints = critical, CA:TRUE",
    "keyUsage = critical, digitalSignature, keyEncipherment, keyCertSign",
    "extendedKeyUsage = serverAuth",
    "subjectAltName = IP:127.0.0.1, DNS:localhost"
  ].join("\n");
  execFileSync("sh", ["-c", `cat <<'EOF' > "$1"\n${conf}\nEOF`, "_", confPath]);
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", keyPath, "-out", certPath,
    "-days", "1", "-config", confPath
  ], { stdio: "ignore" });
  return { keyPath, certPath };
}

async function startJwksServer() {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" }
  });
  const pubKeyObj = await import("node:crypto").then((c) => c.createPublicKey(publicKey));
  const exportedJwk = pubKeyObj.export({ format: "jwk" });
  const payload = JSON.stringify({
    [KEY_ID]: publicKey,
    keys: [{ ...exportedJwk, kid: KEY_ID, alg: "RS256", use: "sig" }]
  });

  const server = http.createServer((req, res) => {
    if (req.url === "/certs") {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300"
      });
      res.end(payload);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const port = await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
  return {
    url: `http://127.0.0.1:${port}/certs`,
    privateKey,
    close: () => new Promise((resolve) => server.close(() => resolve()))
  };
}

async function startWebPubSubMock() {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      if (req.method === "POST") {
        res.writeHead(202, { "Content-Type": "application/json" });
        res.end("{}");
        return;
      }
      if (req.method === "DELETE") {
        res.writeHead(204);
        res.end();
        return;
      }
      res.writeHead(200);
      res.end();
    });
  });
  const port = await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
  return {
    connectionString: `Endpoint=http://127.0.0.1:${port};AccessKey=conformance-webpubsub-test-access-key-0123456789`,
    close: () => new Promise((resolve) => server.close(() => resolve()))
  };
}

async function startAzureHttpsMock(keyPem, certPem) {
  const server = https.createServer({ key: keyPem, cert: certPem }, async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "https://127.0.0.1");

      // Azure AI Search mock
      if (url.pathname.includes("/docs/search")) {
        await readJsonBody(req);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          value: [
            {
              chunk_id: "conf-chunk-1",
              parent_id: "conf-book-1",
              title: "Harrison's Principles of Internal Medicine (Conformance)",
              chunk: "First-line evaluation of community-acquired pneumonia includes chest radiography and severity assessment.",
              book_id: "harrison-medicine",
              specialties: ["internal-medicine"],
              keywords: ["pneumonia", "radiography"],
              population_scope: "mixed",
              source_type: "textbook",
              metadata_version: "1",
              metadata_status: "reviewed"
            }
          ]
        }));
        return;
      }

      // Azure OpenAI Responses API mock
      if (url.pathname.endsWith("/openai/v1/responses")) {
        const body = await readJsonBody(req);

        // Non-streaming query planner call
        if (!body.stream) {
          let currentQuestion = "medical question";
          try {
            const parsedInput = JSON.parse(body.input);
            if (typeof parsedInput?.currentQuestion === "string") {
              currentQuestion = parsedInput.currentQuestion;
            }
          } catch {
            // keep default
          }
          const plan = {
            standaloneQuestion: currentQuestion,
            searchQuery: currentQuestion,
            population: "unspecified",
            populationSourceRef: null,
            specialties: [],
            keywords: ["pneumonia"],
            bookIds: [],
            bookRestriction: "none",
            bookRestrictionSourceRef: null,
            sourceTypes: [],
            needsClarification: false,
            clarificationQuestion: null
          };
          const planJson = JSON.stringify(plan);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({
            id: "resp_conf_plan",
            object: "response",
            status: "completed",
            output_text: planJson,
            output: [
              {
                id: "msg_conf_plan",
                type: "message",
                role: "assistant",
                status: "completed",
                content: [{ type: "output_text", text: planJson, annotations: [] }]
              }
            ],
            usage: { input_tokens: 100, output_tokens: 50 }
          }));
          return;
        }

        // Streaming Responses SSE call
        const isWeb = Array.isArray(body.tools) && body.tools.some((t) => t?.type === "web_search");
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache",
          Connection: "keep-alive"
        });
        const writeEvent = (event) => {
          res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
        };

        if (isWeb) {
          const text = "Web guidance supports chest radiography and severity scoring.";
          writeEvent({ type: "response.output_text.delta", delta: text });
          writeEvent({
            type: "response.completed",
            response: {
              id: "resp_conf_web",
              object: "response",
              status: "completed",
              usage: { input_tokens: 90, output_tokens: 30 },
              output: [
                { id: "ws_1", type: "web_search_call", status: "completed", results: [] },
                {
                  id: "msg_conf_web",
                  type: "message",
                  role: "assistant",
                  status: "completed",
                  content: [
                    {
                      type: "output_text",
                      text,
                      annotations: [
                        {
                          type: "url_citation",
                          url: "https://www.who.int/clinical-guidance",
                          title: "WHO Clinical Guidance",
                          start_index: 0,
                          end_index: text.length
                        }
                      ]
                    }
                  ]
                }
              ]
            }
          });
        } else {
          const part1 = "According to the indexed textbook, ";
          const part2 = "first-line evaluation includes chest radiography and severity assessment [B1].";
          writeEvent({ type: "response.output_text.delta", delta: part1 });
          writeEvent({ type: "response.output_text.delta", delta: part2 });
          writeEvent({
            type: "response.completed",
            response: {
              id: "resp_conf_books",
              object: "response",
              status: "completed",
              usage: { input_tokens: 140, output_tokens: 45 },
              output: [
                {
                  id: "msg_conf_books",
                  type: "message",
                  role: "assistant",
                  status: "completed",
                  content: [{ type: "output_text", text: `${part1}${part2}`, annotations: [] }]
                }
              ]
            }
          });
        }
        res.end();
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: `Unhandled mock path: ${url.pathname}` }));
    } catch (error) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
    }
  });

  const port = await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
  return {
    endpoint: `https://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve()))
  };
}

async function startAzurite(storageDir) {
  const [blobPort, queuePort, tablePort] = await Promise.all([
    findFreePort(),
    findFreePort(),
    findFreePort()
  ]);
  const account = "plutoconf";
  const key = randomBytes(64).toString("base64");
  const azuriteScript = join(API_DIR, "node_modules", "azurite", "dist", "src", "azurite.js");
  const child = spawn(
    process.execPath,
    [
      azuriteScript,
      "--silent",
      "--location", storageDir,
      "--blobHost", "127.0.0.1", "--blobPort", String(blobPort),
      "--queueHost", "127.0.0.1", "--queuePort", String(queuePort),
      "--tableHost", "127.0.0.1", "--tablePort", String(tablePort),
      "--skipApiVersionCheck"
    ],
    {
      env: { ...process.env, AZURITE_ACCOUNTS: `${account}:${key}` },
      stdio: ["ignore", "pipe", "pipe"]
    }
  );
  let logs = "";
  child.stdout.on("data", (d) => { logs = (logs + d).slice(-6000); });
  child.stderr.on("data", (d) => { logs = (logs + d).slice(-6000); });

  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`Azurite exited early: ${logs}`);
    const responses = await Promise.all(
      [blobPort, queuePort, tablePort].map((p) =>
        fetch(`http://127.0.0.1:${p}/`, { method: "HEAD", signal: AbortSignal.timeout(500) }).catch(() => undefined)
      )
    );
    if (responses.every((r) => r?.headers.get("server")?.startsWith("Azurite-"))) {
      ready = true;
      break;
    }
    await delay(250);
  }
  if (!ready) {
    await stopChild(child);
    throw new Error(`Azurite did not become ready: ${logs}`);
  }
  return {
    connectionString: `DefaultEndpointsProtocol=http;AccountName=${account};AccountKey=${key};BlobEndpoint=http://127.0.0.1:${blobPort}/${account};QueueEndpoint=http://127.0.0.1:${queuePort}/${account};TableEndpoint=http://127.0.0.1:${tablePort}/${account}`,
    stop: () => stopChild(child)
  };
}

async function main() {
  if (Number(process.versions.node.split(".")[0]) !== 24) {
    throw new Error("Run conformance tests with Node.js 24.");
  }

  // Ensure apps/api/dist/index.js is built
  if (!existsSync(join(API_DIR, "dist", "index.js"))) {
    execFileSync("bun", ["run", "--cwd", API_DIR, "build"], { stdio: "inherit" });
  }

  const workDir = await mkdtemp(join(tmpdir(), "pluto-conformance-"));
  const storageDir = join(workDir, "azurite");
  const cleanups = [];

  try {
    const { keyPath, certPath } = createSelfSignedCert(workDir);
    const { readFile } = await import("node:fs/promises");
    const [keyPem, certPem] = await Promise.all([readFile(keyPath, "utf8"), readFile(certPath, "utf8")]);

    const jwks = await startJwksServer();
    cleanups.push(() => jwks.close());

    const privateKeyPath = join(workDir, "google-test-key.pem");
    await writeFile(privateKeyPath, jwks.privateKey, { mode: 0o600 });

    const webPubSub = await startWebPubSubMock();
    cleanups.push(() => webPubSub.close());

    const azureMock = await startAzureHttpsMock(keyPem, certPem);
    cleanups.push(() => azureMock.close());

    const azurite = await startAzurite(storageDir);
    cleanups.push(() => azurite.stop());

    const funcPort = await findFreePort();
    const funcBin = join(API_DIR, "node_modules", "azure-functions-core-tools", "bin", `func${process.platform === "win32" ? ".exe" : ""}`);
    if (!existsSync(funcBin)) {
      throw new Error("Azure Functions Core Tools is missing. Run bun install --frozen-lockfile in apps/api.");
    }

    const baseEnv = Object.fromEntries(
      ["PATH", "SystemRoot", "WINDIR", "TEMP", "TMP", "USERPROFILE", "HOME", "APPDATA", "LOCALAPPDATA", "COMSPEC", "PROCESSOR_ARCHITECTURE"]
        .filter((k) => process.env[k])
        .map((k) => [k, process.env[k]])
    );

    const funcEnv = {
      ...baseEnv,
      PATH: `${dirname(process.execPath)}${delimiter}${baseEnv.PATH ?? ""}`,
      NODE_EXTRA_CA_CERTS: certPath,
      FUNCTIONS_WORKER_RUNTIME: "node",
      FUNCTIONS_CORE_TOOLS_TELEMETRY_OPTOUT: "1",
      AzureWebJobsSecretStorageType: "files",
      AzureWebJobsStorage: azurite.connectionString,
      CASE_STORAGE_CONNECTION_STRING: azurite.connectionString,
      ENABLE_CASE_ANALYSIS: "true",
      ALLOWED_ORIGINS: `${ALLOWED_ORIGIN},http://localhost:3201`,
      AZURE_OPENAI_ENDPOINT: azureMock.endpoint,
      AZURE_OPENAI_API_KEY: "conformance-synthetic-openai-key",
      AZURE_OPENAI_CHAT_DEPLOYMENT: "gpt-conformance",
      AZURE_SEARCH_ENDPOINT: azureMock.endpoint,
      AZURE_SEARCH_API_KEY: "conformance-synthetic-search-key",
      AZURE_SEARCH_INDEX: "native",
      ENABLE_WEB_SEARCH: "true",
      CHAT_ENABLED: "true",
      ENABLE_BOOK_VISUALS: "false",
      ENABLE_BOOK_OCR_EVIDENCE: "false",
      GOOGLE_CLIENT_IDS: `${WEB_CLIENT_ID},${MOBILE_CLIENT_ID}`,
      GOOGLE_CERTS_URL: jwks.url,
      WEBPUBSUB_CONNECTION_STRING: webPubSub.connectionString,
      WEBPUBSUB_HUB: "medeula"
    };

    const funcChild = spawn(funcBin, ["start", "--port", String(funcPort)], {
      cwd: API_DIR,
      env: funcEnv,
      stdio: ["ignore", "pipe", "pipe"]
    });
    cleanups.push(() => stopChild(funcChild));

    let funcLogs = "";
    funcChild.stdout.on("data", (d) => { funcLogs = (funcLogs + d).slice(-16000); });
    funcChild.stderr.on("data", (d) => { funcLogs = (funcLogs + d).slice(-16000); });

    const baseUrl = `http://127.0.0.1:${funcPort}`;
    let ready = false;
    for (let i = 0; i < 120; i++) {
      if (funcChild.exitCode !== null) {
        throw new Error(`Functions host exited early:\n${funcLogs}`);
      }
      const res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(700) }).catch(() => undefined);
      if (res?.ok) {
        const body = await res.json().catch(() => undefined);
        if (body?.status === "ok") {
          ready = true;
          break;
        }
      }
      await delay(500);
    }
    if (!ready) {
      throw new Error(`Functions host did not become ready:\n${funcLogs}`);
    }

    const testExitCode = await new Promise((resolve, reject) => {
      const testChild = spawn("bun", ["test", "tests/conformance"], {
        cwd: ROOT,
        stdio: "inherit",
        env: {
          ...process.env,
          BASE_URL: baseUrl,
          CONFORMANCE_ORIGIN: ALLOWED_ORIGIN,
          CONFORMANCE_PRIVATE_KEY_PATH: privateKeyPath,
          CONFORMANCE_KID: KEY_ID,
          CONFORMANCE_WEB_CLIENT_ID: WEB_CLIENT_ID,
          CONFORMANCE_MOBILE_CLIENT_ID: MOBILE_CLIENT_ID
        }
      });
      testChild.on("error", reject);
      testChild.on("exit", (code) => resolve(code ?? 1));
    });

    if (testExitCode !== 0) {
      console.error("--- Functions Host Logs ---\n" + funcLogs);
      process.exitCode = testExitCode;
    }
  } finally {
    for (const cleanup of cleanups.reverse()) {
      await cleanup().catch(() => undefined);
    }
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

await main();
