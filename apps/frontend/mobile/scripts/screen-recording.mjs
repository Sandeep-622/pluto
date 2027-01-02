// Records a phone's screen, and keeps the list of results from which join-videos.mjs makes the videos of a test run.
// A recording problem only gives a warning. It never fails a test.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const warn = (message) => console.log(`${process.env.GITHUB_ACTIONS ? "::warning::" : "Warning: "}${message}`);

const exitOf = (child) => (child.exitCode !== null || child.signalCode !== null ? Promise.resolve(true) : new Promise((done) => child.once("exit", () => done(true))));
const within = (ms, promise) => Promise.race([promise, delay(ms, false, { ref: false })]);

async function startAndroid(id, file) {
  const device = id ? ["-s", id] : [];
  // Unlike /sdcard, this folder can be written to as soon as the phone has started.
  const onPhone = "/data/local/tmp/medeula-recording.mp4";
  let problem;
  // Not every encoder accepts the smaller size. Without one, Android uses the size of the screen.
  for (const size of [["--size", "540x1200"], []]) {
    // Without a time limit Android 15 records for up to 30 minutes instead of 3.
    const child = spawn("adb", [...device, "shell", "screenrecord", "--time-limit", "0", ...size, "--bit-rate", "1500000", onPhone], { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.on("error", (error) => { output += error.message; });
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => { output += data; });
    if (await within(5000, exitOf(child))) {
      problem = `screenrecord stopped at once. ${output.trim()}`;
      continue;
    }
    return async () => {
      // screenrecord must end by itself on the phone, or the file cannot be played.
      if (child.exitCode === null) execFileSync("adb", [...device, "shell", "pkill", "-INT", "screenrecord"]);
      else warn(`screenrecord stopped before the test ended. ${output.trim()}`);
      if (!await within(20_000, exitOf(child))) throw new Error("screenrecord did not stop.");
      execFileSync("adb", [...device, "pull", onPhone, file], { stdio: "ignore" });
      execFileSync("adb", [...device, "shell", "rm", "-f", onPhone]);
    };
  }
  throw new Error(problem);
}

async function startIos(id, file) {
  const full = `${file}.full.mp4`;
  let output = "";
  // On GitHub's Macs the recorder can take long to start, and sometimes never does, so it gets a second try.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const child = spawn("xcrun", ["simctl", "io", id, "recordVideo", "--codec", "h264", "--force", full], { stdio: ["ignore", "pipe", "pipe"] });
    output = "";
    const started = new Promise((done) => {
      const read = (data) => {
        output += data;
        if (output.includes("Recording started")) done(true);
      };
      child.stdout.on("data", read);
      child.stderr.on("data", read);
      child.once("error", () => done(false));
      child.once("exit", () => done(false));
    });
    if (await within(60_000, started)) {
      return async () => {
        child.kill("SIGINT");
        if (!await within(60_000, exitOf(child))) {
          child.kill("SIGKILL");
          throw new Error("simctl did not finish the file.");
        }
        // simctl records at full size, about 25 MB a minute. macOS can make that three times smaller by itself.
        try {
          execFileSync("avconvert", ["--source", full, "--output", file, "--preset", "Preset960x540", "--replace"], { stdio: "pipe" });
          rmSync(full);
        } catch {
          renameSync(full, file);
        }
      };
    }
    // Killed at once, it would leave the simulator believing that a recording is still going on.
    child.kill("SIGINT");
    if (!await within(20_000, exitOf(child))) child.kill("SIGKILL");
  }
  throw new Error(`simctl did not start recording. ${output.trim()}`);
}

/** Starts recording and returns the function that stops it. That one resolves to whether there is a video. */
export async function startRecording({ platform, id }, file) {
  mkdirSync(dirname(file), { recursive: true });
  const problem = (error) => {
    warn(`There is no recording ${file}: ${error.message}`);
    return false;
  };
  try {
    const stop = await (platform === "ios" ? startIos(id, file) : startAndroid(id, file));
    return async () => {
      try {
        await stop();
        if (!existsSync(file) || !statSync(file).size) throw new Error("The file is empty.");
        return true;
      } catch (error) {
        return problem(error);
      }
    };
  } catch (error) {
    problem(error);
    return async () => false;
  }
}

/**
 * Adds one result to results.json in the folder with the recordings:
 * { video: joined video it belongs to, test, attempt, passed, recording: file name or null, notes: [lines] }
 */
export function addResult(folder, result) {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, "results.json");
  const results = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
  writeFileSync(file, `${JSON.stringify([...results, { attempt: 1, notes: [], ...result }], null, 2)}\n`);
}

/** Runs one test while recording it, and adds its result. Without a folder nothing is recorded. */
export async function recordTest({ phone, folder, video, test, attempt = 1 }, run) {
  if (!folder) return run();
  const recording = `${video}-${test}-${attempt}.mp4`;
  const stop = await startRecording(phone, join(folder, recording));
  let outcome = { passed: false };
  try {
    outcome = await run();
    return outcome;
  } catch (error) {
    outcome.notes = [error.message.split("\n")[0]];
    throw error;
  } finally {
    const saved = await stop();
    addResult(folder, { video, test, attempt, passed: outcome.passed, recording: saved ? recording : null, notes: outcome.notes ?? [] });
  }
}
