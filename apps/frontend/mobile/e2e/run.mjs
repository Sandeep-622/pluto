// Runs the journeys on phones where the demo app is installed. Each journey gets a freshly started demo server, so none
// depends on another. Run: bun run e2e -- --device <id> [--device <id>] [options] [journey ...]
import { spawn } from "node:child_process";
import { appendFileSync, copyFileSync, createWriteStream, mkdirSync, readdirSync, rmSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { demoPorts } from "../../../../scripts/demo-ports.mjs";
import { connectAndroid, lostAndroid, startDemoServer } from "../scripts/demo-server.mjs";
import { recordTest } from "../scripts/screen-recording.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const maestro = process.env.MAESTRO ?? "maestro";
const twoPhones = "two-phones";
const offline = "offline";
const usage = `Usage: bun run e2e -- --device <id> [--device <id>] [journey ...]
  --times <n>       run each journey n times
  --retries <n>     run a failed journey up to n times more, and say so
  --record <folder> save a video of each journey
  --out <folder>    where results and screenshots go (/tmp/medeula-e2e)`;
const all = [...readdirSync(join(here, "journeys")).map((file) => basename(file, ".yaml")).sort(), twoPhones];

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    device: { type: "string", multiple: true, default: [] },
    times: { type: "string", default: "1" },
    retries: { type: "string", default: "0" },
    record: { type: "string" },
    out: { type: "string", default: "/tmp/medeula-e2e" }
  }
});
const times = Number(values.times);
const retries = Number(values.retries);
const unknown = positionals.filter((name) => !all.includes(name));
if (!values.device.length || unknown.length || !(times >= 1) || !(retries >= 0)) {
  if (unknown.length) console.error(`Unknown journey: ${unknown.join(", ")}`);
  console.error(`${usage}\nJourneys: ${all.join(", ")}`);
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

let stopServer = async () => undefined;
let stopping = false;
process.on("uncaughtException", (error) => {
  console.error(error.message);
  void stopServer().then(() => process.exit(1));
});

// Maestro puts screenshots deep inside its own folders. This gives them names such as ios-drawer-pinned.png.
function collectScreenshots(from, prefix) {
  for (const file of readdirSync(from, { recursive: true })) {
    if (/takeScreenshot[\\/][^\\/]+\.png$/.test(file)) copyFileSync(join(from, file), join(resolve(values.out), `${prefix}-${basename(file)}`));
  }
}

function runFlow({ id, platform }, journey, round, attempt) {
  const flow = journey === twoPhones ? join(here, twoPhones, `${platform}.yaml`) : join(here, "journeys", `${journey}.yaml`);
  const out = join(resolve(values.out), "runs", `${platform}-${journey}-${round}${attempt > 1 ? `-try${attempt}` : ""}`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const started = Date.now();
  return new Promise((done) => {
    const log = createWriteStream(join(out, "output.txt"));
    const child = spawn(maestro, ["--no-ansi", "--device", id, "test", "--test-output-dir", out, "-e", `CONTROL_PORT=${demoPorts.control}`, flow], { env: { ...process.env, MAESTRO_CLI_NO_ANALYTICS: "1" } });
    child.stdout.pipe(log);
    child.stderr.pipe(log);
    child.once("error", (error) => done({ passed: false, note: error.message }));
    child.once("exit", (code) => {
      const passed = code === 0;
      collectScreenshots(out, `${platform}-${journey}`);
      console.log(`${passed ? "pass" : "FAIL"}  ${platform}  ${journey}  round ${round}${attempt > 1 ? `  try ${attempt}` : ""}  ${Math.round((Date.now() - started) / 1000)} s${passed ? "" : `  see ${out}`}`);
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

// GitHub's emulators sometimes drop their connection to adb, which ends the journey. That says nothing about the app.
const maxLost = 2;

// Resolves to each phone with the try on which it passed, or 0 if it never did. A try during which the connection to the
// emulator broke does not count as one of the retries.
async function runJourney(journey, round, group) {
  const passedOn = new Map(group.map((phone) => [phone, 0]));
  let lost = 0;
  for (let attempt = 1; attempt <= retries + 1 + lost && !stopping; attempt++) {
    const failed = group.filter((phone) => !passedOn.get(phone));
    if (!failed.length) break;
    // Before every try, because an emulator forgets this whenever adb loses it for a moment.
    for (const { id, platform } of failed) if (platform === "android") connectAndroid(id);
    stopServer = await startDemoServer(...(journey === offline ? ["--offline-switch"] : []));
    try {
      // The two phones of a shared journey need each other, so both start again.
      await Promise.all((journey === twoPhones ? group : failed).map(async (phone) => {
        const test = times > 1 ? `${journey}-round${round}` : journey;
        const { passed, note } = await recordTest({ phone, folder: values.record, video: `${phone.platform}-tests`, test, attempt }, async () => {
          const result = await runFlow(phone, journey, round, attempt);
          if (result.passed || phone.platform !== "android" || !lostAndroid(phone.id)) return result;
          if (retries && lost < maxLost) lost++;
          const reason = "The emulator lost its connection to adb during this try.";
          return { ...result, note: reason, notes: [reason] };
        });
        if (note) console.error(note);
        passedOn.set(phone, passed ? attempt : 0);
      }));
    } finally {
      await stopServer();
    }
  }
  return passedOn;
}

const tally = new Map();
let failed = false;
for (let round = 1; round <= times; round++) {
  for (const journey of journeys) {
    // Both phones would share the switch that takes the server offline.
    for (const group of journey === offline ? phones.map((phone) => [phone]) : [phones]) {
      if (stopping) break;
      for (const [{ platform }, attempt] of await runJourney(journey, round, group)) {
        const key = `${platform}  ${journey}`;
        const { passed, retried } = tally.get(key) ?? { passed: 0, retried: 0 };
        tally.set(key, { passed: passed + Number(attempt > 0), retried: retried + Number(attempt > 1) });
        failed ||= !attempt;
      }
    }
  }
}
console.log(`\nPassed out of ${times}:`);
for (const [key, { passed, retried }] of tally) console.log(`${passed}  ${key}${retried ? `  (${retried} only after a retry)` : ""}`);
// Tells the workflow to keep the logs of a run that passed only after a retry.
if (process.env.GITHUB_OUTPUT && [...tally.values()].some(({ retried }) => retried)) appendFileSync(process.env.GITHUB_OUTPUT, "retried=true\n");
process.exitCode = failed ? 1 : 0;
