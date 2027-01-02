// Checks the accessibility of the demo app's main screens, with Google's checks on Android and Apple's on iPhone. Fails on
// missing labels and low contrast, apart from accessibility/exceptions.json.
// Run: node scripts/accessibility.mjs --device <id> --tests <audit APK or folder with the .xctestrun>
//   [--retries <n>] [--record <folder>] [--out <folder>]
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { describeFinding, judgeFindings } from "./accessibility-findings.mjs";
import { connectAndroid, startDemoServer } from "./demo-server.mjs";
import { recordTest } from "./screen-recording.mjs";

const { values } = parseArgs({
  options: { device: { type: "string" }, tests: { type: "string" }, retries: { type: "string", default: "0" }, record: { type: "string" }, out: { type: "string", default: "/tmp/medeula-accessibility" } }
});
const { device, tests } = values;
if (!device || !tests) {
  console.error("Usage: node scripts/accessibility.mjs --device <id> --tests <audit APK or folder with the .xctestrun> [--retries <n>] [--record <folder>] [--out <folder>]");
  process.exit(1);
}
const platform = tests.endsWith(".apk") ? "android" : "ios";
const appId = "com.medeula.app.demo";
// Six screens, on Android in light and dark mode. Fewer means that the audit did not get everywhere.
const expectedScreens = platform === "android" ? 12 : 6;

const adb = (...args) => execFileSync("adb", ["-s", device, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const simctl = (...args) => execFileSync("xcrun", ["simctl", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

// Both start signed out, in light mode, with nothing saved.
function prepareAndroid() {
  connectAndroid(device);
  adb("install", "-r", "-t", tests);
  adb("shell", "cmd", "uimode", "night", "no");
  adb("shell", "pm", "clear", appId);
  adb("shell", "am", "start", "-n", `${appId}/.MainActivity`);
  return ["adb", ["-s", device, "shell", "am", "instrument", "-w", "-r", "com.medeula.accessibility/androidx.test.runner.AndroidJUnitRunner"]];
}

function prepareIos() {
  const testRun = readdirSync(tests).find((file) => file.endsWith(".xctestrun"));
  if (!testRun) throw new Error(`There is no .xctestrun file in ${tests}.`);
  simctl("ui", device, "appearance", "light");
  try {
    simctl("terminate", device, appId);
  } catch {
    // It was not running.
  }
  simctl("keychain", device, "reset");
  const data = simctl("get_app_container", device, appId, "data");
  for (const folder of ["Documents", "Library"]) rmSync(join(data, folder), { recursive: true, force: true });
  return ["xcodebuild", ["test-without-building", "-xctestrun", join(tests, testRun), "-destination", `id=${device}`]];
}

function runAudit([command, args]) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => { output += data; });
    child.once("error", fail);
    // adb reports success even when a test failed.
    child.once("close", (code) => done({ output, finished: code === 0 && (platform === "ios" || /^OK \(1 test\)/m.test(output)) }));
  });
}

async function audit() {
  const { output, finished } = await runAudit(platform === "android" ? prepareAndroid() : prepareIos());
  const out = resolve(values.out);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${platform}-output.txt`), output);
  if (!finished) throw new Error(`The audit did not finish: ${/AssertionError: .*|error: .*/.exec(output)?.[0] ?? "see the log"}`);

  const lines = [...output.matchAll(/audit=(\{.*\})/g)].map(([, json]) => JSON.parse(json));
  const screens = lines.filter((line) => !line.check).length;
  if (screens !== expectedScreens) throw new Error(`The audit checked ${screens} screens instead of ${expectedScreens}.`);
  const findings = lines.filter((line) => line.check);
  writeFileSync(join(out, `${platform}-findings.json`), `${JSON.stringify(findings, null, 2)}\n`);

  const exceptions = JSON.parse(readFileSync(new URL("../accessibility/exceptions.json", import.meta.url), "utf8"));
  const { failed, excepted, reported, unused } = judgeFindings(platform, findings, exceptions);
  const counts = new Map();
  for (const { check } of reported) counts.set(check, (counts.get(check) ?? 0) + 1);
  const notes = [
    ...failed.map(describeFinding),
    ...exceptions.filter((exception) => exception.platform === platform && !unused.includes(exception)).map(({ screen, label, reason }) => `exception for "${label}" on ${screen}: ${reason}`),
    ...unused.map(({ screen, label }) => `the exception for "${label}" on ${screen} was not needed`),
    `${screens} screens checked. Reported only: ${[...counts].map(([check, count]) => `${check} ${count}`).join(", ") || "nothing"}`
  ];
  for (const note of notes) console.log(note);
  console.log(`${failed.length} problems, ${excepted.length} with an exception.`);
  return { passed: failed.length === 0, notes };
}

// A walk through the app that gets stuck is tried again. A finding never is.
async function auditWithRetries() {
  for (let attempt = 1; ; attempt++) {
    try {
      return await recordTest({ phone: { platform, id: device }, folder: values.record, video: `${platform}-tests`, test: "accessibility", attempt }, audit);
    } catch (error) {
      if (attempt > Number(values.retries)) throw error;
      console.log(`${error.message}\nTrying again.`);
    }
  }
}

const stopServer = await startDemoServer();
try {
  const { passed } = await auditWithRetries();
  console.log(`Accessibility audit ${passed ? "passed" : "FAILED"}.`);
  process.exitCode = passed ? 0 : 1;
} catch (error) {
  console.error("Accessibility audit failed:", error.message);
  process.exitCode = 1;
} finally {
  await stopServer();
}
