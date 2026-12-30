// Runs the journeys on phones where the demo app is installed. Each journey gets a freshly started demo server, so none
// depends on another. Run: bun run e2e -- --device <id> [--device <id>] [--times 3] [--out <folder>] [journey ...]
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, createWriteStream, mkdirSync, readdirSync, rmSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { demoPorts } from "../../../../scripts/demo-ports.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "../../../..");
const maestro = process.env.MAESTRO ?? "maestro";
const twoPhones = "two-phones";
const all = [...readdirSync(join(here, "journeys")).map((file) => basename(file, ".yaml")).sort(), twoPhones];

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { device: { type: "string", multiple: true, default: [] }, times: { type: "string", default: "1" }, out: { type: "string", default: "/tmp/medeula-e2e" } }
});
const times = Number(values.times);
const unknown = positionals.filter((name) => !all.includes(name));
if (!values.device.length || unknown.length || !Number.isInteger(times) || times < 1) {
  if (unknown.length) console.error(`Unknown journey: ${unknown.join(", ")}`);
  console.error(`Usage: bun run e2e -- --device <id> [--device <id>] [--times 3] [--out <folder>] [journey ...]\nJourneys: ${all.join(", ")}`);
  process.exit(1);
}

// Simulators have a UUID. Everything else is an Android serial number.
const phones = values.device.map((id) => ({ id, platform: /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/i.test(id) ? "ios" : "android" }));
const bothPlatforms = new Set(phones.map(({ platform }) => platform)).size === 2 && phones.length === 2;
const journeys = (positionals.length ? positionals : all).filter((name) => {
  if (name !== twoPhones || bothPlatforms) return true;
  console.log(`${twoPhones} is skipped: it needs one Android device and one iPhone.`);
  return false;
});

// The app always calls 7071 on Android. The live updates use the address the server gives, which has the real port.
for (const { id } of phones.filter(({ platform }) => platform === "android")) {
  for (const [from, to] of [[7071, demoPorts.api], [demoPorts.realtime, demoPorts.realtime]]) execFileSync("adb", ["-s", id, "reverse", `tcp:${from}`, `tcp:${to}`]);
}

let server;
let stopping = false;
process.on("uncaughtException", (error) => {
  console.error(error.message);
  void stopServer().then(() => process.exit(1));
});

function startServer() {
  return new Promise((done, fail) => {
    let output = "";
    server = spawn(process.execPath, [join(root, "scripts/demo-api.mjs")], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    const read = (data) => {
      output += data;
      if (output.includes("Medeula demo API:")) done();
    };
    server.stdout.on("data", read);
    server.stderr.on("data", read);
    server.once("exit", () => fail(new Error(`The demo server stopped.\n${output}`)));
  });
}

async function stopServer() {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise((done) => server.once("exit", done));
  server.kill("SIGTERM");
  await exited;
}

// Maestro puts screenshots deep inside its own folders. This gives them names such as ios-drawer-pinned.png.
function collectScreenshots(from, prefix) {
  for (const file of readdirSync(from, { recursive: true })) {
    if (/takeScreenshot[\\/][^\\/]+\.png$/.test(file)) copyFileSync(join(from, file), join(resolve(values.out), `${prefix}-${basename(file)}`));
  }
}

function runFlow({ id, platform }, journey, round) {
  const flow = journey === twoPhones ? join(here, twoPhones, `${platform}.yaml`) : join(here, "journeys", `${journey}.yaml`);
  const out = join(resolve(values.out), "runs", `${platform}-${journey}-${round}`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const started = Date.now();
  return new Promise((done) => {
    const log = createWriteStream(join(out, "output.txt"));
    const child = spawn(maestro, ["--no-ansi", "--device", id, "test", "--test-output-dir", out, flow], { env: { ...process.env, MAESTRO_CLI_NO_ANALYTICS: "1" } });
    child.stdout.pipe(log);
    child.stderr.pipe(log);
    child.once("error", (error) => done({ passed: false, note: error.message }));
    child.once("exit", (code) => {
      const passed = code === 0;
      collectScreenshots(out, `${platform}-${journey}`);
      console.log(`${passed ? "pass" : "FAIL"}  ${platform}  ${journey}  round ${round}  ${Math.round((Date.now() - started) / 1000)} s${passed ? "" : `  see ${out}`}`);
      done({ passed });
    });
  });
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopping = true;
    void stopServer().then(() => process.exit(1));
  });
}

const passes = new Map();
let failed = false;
for (let round = 1; round <= times; round++) {
  for (const journey of journeys) {
    if (stopping) break;
    await startServer();
    try {
      const results = await Promise.all(phones.map((phone) => runFlow(phone, journey, round)));
      results.forEach(({ passed, note }, index) => {
        if (note) console.error(note);
        failed ||= !passed;
        const key = `${phones[index].platform}  ${journey}`;
        passes.set(key, (passes.get(key) ?? 0) + Number(passed));
      });
    } finally {
      await stopServer();
    }
  }
}
console.log(`\nPassed out of ${times}:`);
for (const [key, count] of passes) console.log(`${count}  ${key}`);
process.exitCode = failed ? 1 : 0;
