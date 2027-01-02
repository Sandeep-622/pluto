// Signs in to the demo app and lets Android's Monkey tool tap and swipe at random, only inside the app. Fails if the app
// crashes, freezes, or does not open normally afterwards.
// Run: node scripts/stress-test.mjs [--device <id>] [--seed <number>] [--events 3000] [--record <folder>]
import { spawn } from "node:child_process";
import { randomInt } from "node:crypto";
import { once } from "node:events";
import { parseArgs } from "node:util";
import { androidDevice } from "./android-device.mjs";
import { connectAndroid, startDemoServer } from "./demo-server.mjs";
import { recordTest } from "./screen-recording.mjs";

const { values } = parseArgs({
  options: { device: { type: "string" }, seed: { type: "string" }, events: { type: "string", default: "3000" }, record: { type: "string" } }
});
const seed = values.seed ?? String(randomInt(1, 1_000_000));
const notes = [`${values.events} random taps and swipes with seed ${seed}`];
const appId = "com.medeula.app.demo";
const { run, shell, readScreen, until, tap, requireRunning, openApp } = androidDevice(appId, values.device);

const signIn = () => until("The sign-in screen", 60, () => {
  const screen = readScreen();
  return screen.includes("Continue as demo user") && screen;
});
const chat = () => until("The chat", 60, () => readScreen().includes("open-navigation"));

async function monkey() {
  const options = ["-p", appId, "-s", seed, "--throttle", "100", "--pct-touch", "70", "--pct-motion", "25", "--pct-nav", "5", "-v", values.events];
  const child = spawn("adb", [...(values.device ? ["-s", values.device] : []), "shell", "monkey", ...options], { stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => { output += data; });
  await once(child, "close");
  requireRunning();
  // Monkey stops early when something goes wrong, so a run that did not finish is never a pass.
  if (!output.includes("// Monkey finished")) throw new Error(`Monkey stopped early:\n${output.slice(-2000)}`);
}

async function stressTest() {
  shell("pm", "clear", appId);
  run(["logcat", "-G", "16M"]);
  run(["logcat", "-b", "all", "-c"]);
  openApp();
  tap(await signIn(), "Continue as demo user");
  await chat();

  // Pinning keeps random swipes from opening the notification shade or another app.
  const task = /\bt(\d+)\b/.exec(/topResumedActivity=.*/.exec(shell("dumpsys", "activity", "activities"))?.[0] ?? "")?.[1];
  if (!task) throw new Error("The app is not in front.");
  shell("am", "task", "lock", task);
  try {
    await monkey();
  } finally {
    shell("am", "task", "lock", "stop");
  }

  // Whatever was open, the app must start again and still work.
  shell("am", "force-stop", appId);
  openApp();
  const screen = await until("The app after the stress test", 60, () => {
    const now = readScreen();
    return (now.includes("open-navigation") || now.includes("Continue as demo user") || now.includes("Tell us a little about you")) && now;
  });
  if (screen.includes("Continue as demo user")) {
    tap(screen, "Continue as demo user");
    await chat();
  }
  requireRunning();
  return { passed: true, notes };
}

async function main() {
  console.log(`Seed ${seed}. Repeat the same taps with --seed ${seed}.`);
  connectAndroid(values.device);
  const stopServer = await startDemoServer();
  try {
    await recordTest({ phone: { platform: "android", id: values.device }, folder: values.record, video: "android-tests", test: "stress" }, stressTest);
    console.log("Stress test passed.");
  } finally {
    await stopServer();
  }
}

main().catch((error) => {
  console.error(`Stress test failed with seed ${seed}:`, error.message);
  process.exitCode = 1;
});
