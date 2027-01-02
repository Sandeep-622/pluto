import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile, copyFile, rm } from "node:fs/promises";
import { dirname, delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import net from "node:net";
import { stopChild } from "./process.mjs";
import { startLocalStorage } from "./storage.mjs";

/**
 * demoRealtime turns on the seeded demo mode and is the connection string of its local realtime server. The demo runs in
 * the small host from tests/fixtures/demo/host.ts instead of the Functions host.
 */
export async function startTestHost({ demoRealtime, port = 7071, storagePort = 10010, webPort = 3201 } = {}) {
  if (Number(process.versions.node.split(".")[0]) !== 24) throw new Error("Test the Functions host with Node.js 24.");
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", () => reject(new Error(`Port ${port} is in use. Stop that API before running tests.`)));
    server.listen(port, "127.0.0.1", () => server.close(resolve));
  });
  const api = fileURLToPath(new URL("..", import.meta.url));
  const folder = join(api, ".test-host");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "package.json"), JSON.stringify({ type: "module", main: "index.js" }));
  await writeFile(join(folder, "events.jsonl"), "");
  await copyFile(join(api, "host.json"), join(folder, "host.json"));
  await build({ entryPoints: { index: join(api, "..", "..", "tests", "fixtures", "functions.ts"), "case-file-worker": join(api, "src", "case-file-worker.ts"), ...(demoRealtime ? { "demo-seed": join(api, "..", "..", "tests", "fixtures", "demo", "seed.ts") } : {}) }, outdir: folder, bundle: true, packages: "external", ...(demoRealtime ? { alias: { "@azure/functions": join(api, "..", "..", "tests", "fixtures", "demo", "host.ts") } } : {}), platform: "node", target: "node24", format: "esm" });
  const env = Object.fromEntries(["PATH", "SystemRoot", "WINDIR", "TEMP", "TMP", "USERPROFILE", "HOME", "APPDATA", "LOCALAPPDATA", "COMSPEC", "PROCESSOR_ARCHITECTURE"].filter((key) => process.env[key]).map((key) => [key, process.env[key]]));
  const storageFolder = await mkdtemp(join(folder, "storage-"));
  const storage = await startLocalStorage(storageFolder, storagePort);
  Object.assign(env, { PATH: `${dirname(process.execPath)}${delimiter}${env.PATH}`, FUNCTIONS_WORKER_RUNTIME: "node", AzureWebJobsSecretStorageType: "files", AzureWebJobsStorage: storage.connectionString, CASE_STORAGE_CONNECTION_STRING: storage.connectionString, FUNCTIONS_CORE_TOOLS_TELEMETRY_OPTOUT: "1", ALLOWED_ORIGINS: `http://localhost:${webPort},http://127.0.0.1:${webPort},http://127.0.0.1:3100` });
  if (demoRealtime) {
    Object.assign(env, { PLUTO_DEMO_MODE: "true", PLUTO_DEMO_REALTIME: demoRealtime });
    try { await runDemoSeed(folder, env); }
    catch (error) { await storage.stop(); await rm(storageFolder, { recursive: true, force: true }); throw error; }
  }
  const [command, args] = demoRealtime
    ? [process.execPath, [join(folder, "index.js")]]
    : [join(api, "node_modules", "azure-functions-core-tools", "bin", `func${process.platform === "win32" ? ".exe" : ""}`), ["start", "--port", String(port)]];
  const child = spawn(command, args, { cwd: folder, env: { ...env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
  let logs = "";
  child.stdout.on("data", (value) => { logs = (logs + value).slice(-12000); });
  child.stderr.on("data", (value) => { logs = (logs + value).slice(-12000); });
  let failure;
  child.on("error", (error) => { failure = error; });
  let stopping;
  const stop = () => stopping ??= Promise.all([stopChild(child), storage.stop()]).then(() => rm(storageFolder, { recursive: true, force: true }));
  void storage.exited.then(() => { if (!stopping) { failure = new Error("Local test storage exited unexpectedly."); void stop().catch((error) => { console.error(error.message); process.exitCode = 1; }); } });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 120; attempt++) {
      if (failure) throw failure;
      if (child.exitCode !== null) throw new Error(`Functions host exited: ${logs}`);
      const response = await fetch(`http://localhost:${port}/api/health`, { signal: AbortSignal.timeout(700) }).catch((error) => {
        if (!(error instanceof TypeError) && error.name !== "TimeoutError") throw error;
        return undefined;
      });
      if (response?.ok && response.headers.get("x-pluto-test-host") === "true") { ready = true; break; }
      await delay(500);
    }
    if (!ready) throw new Error(`Functions test host did not become ready: ${logs}`);
    console.log("Local Functions test host ready; external provider calls are blocked.");
    return { stop, logs: () => logs, events: async () => (await readFile(join(folder, "events.jsonl"), "utf8")).trim().split("\n").filter(Boolean).map((line) => JSON.parse(line).event), exited: new Promise((resolve) => child.once("exit", resolve)) };
  } catch (error) { await stop(); throw error; }
}

async function runDemoSeed(folder, env) {
  const code = await new Promise((resolve, reject) => {
    const seed = spawn(process.execPath, [join(folder, "demo-seed.js")], { cwd: folder, env, stdio: "inherit" });
    seed.once("error", reject);
    seed.once("exit", resolve);
  });
  if (code !== 0) throw new Error("The demo data could not be created.");
}
