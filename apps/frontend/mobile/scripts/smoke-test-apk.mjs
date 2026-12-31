// Installs the release APK on the only connected emulator and checks that it starts, draws the sign-in screen, and gets an
// answer from Google. Run: node scripts/smoke-test-apk.mjs <apk> [--out-dir <folder>]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { "out-dir": { type: "string", default: "/tmp/apk-smoke" } } });
const apk = positionals[0];
if (!apk || !existsSync(apk)) {
  console.error("Usage: node scripts/smoke-test-apk.mjs <apk> [--out-dir <folder>]");
  process.exit(1);
}
const outDir = resolve(values["out-dir"]);
mkdirSync(outDir, { recursive: true });

const appId = "com.medeula.app";
const signInLabel = "Sign in with Google";
// Google's own screens: the account sheet, the sign-in dialog, and the one that adds an account to the phone.
const googleScreens = /CredentialSelectorActivity|GoogleSignInActivity|AssistedSignInActivity|PreAddAccountActivity|AddAccountActivity|MinuteMaidActivity/;

const run = (args, encoding = "utf8") => execFileSync("adb", args, { encoding, maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
const shell = (...args) => run(["shell", ...args]);
const screenshot = (name) => writeFileSync(resolve(outDir, `${name}.png`), run(["exec-out", "screencap", "-p"], "buffer"));

function readScreen() {
  try {
    shell("uiautomator", "dump", "/sdcard/window_dump.xml");
    return shell("cat", "/sdcard/window_dump.xml");
  } catch {
    // The dump fails while the screen is still moving.
    return "";
  }
}

// The activity in front, such as "com.medeula.app/.MainActivity", or "" while one screen replaces another. Unlike the
// screen dump, this also works while something on the screen is moving.
function frontActivity() {
  return /topResumedActivity=ActivityRecord\{\S+ \S+ (\S+)/.exec(shell("dumpsys", "activity", "activities"))?.[1] ?? "";
}

const openApp = () => shell("am", "start", "-n", `${appId}/.MainActivity`);

// Presses Back only while another screen covers the app. One Back too many would close the app, so it is opened again
// if that happens.
function returnToApp() {
  const front = frontActivity();
  if (!front || front.startsWith(`${appId}/`)) return;
  if (/launcher/i.test(front)) openApp();
  else shell("input", "keyevent", "4");
}

async function until(description, seconds, find) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await delay(1000)) {
    const found = find();
    if (found) return found;
  }
  screenshot("failure");
  throw new Error(`${description} did not appear within ${seconds} seconds.`);
}

function tap(screen, label) {
  const node = [...screen.matchAll(/<node\b[^>]*>/g)].map(([tag]) => tag).find((tag) => tag.includes(`text="${label}"`) || tag.includes(`content-desc="${label}"`));
  const bounds = node && /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node)?.slice(1).map(Number);
  if (!bounds) throw new Error(`"${label}" is not on the screen.`);
  const [left, top, right, bottom] = bounds;
  shell("input", "tap", String(Math.round((left + right) / 2)), String(Math.round((top + bottom) / 2)));
}

function requireRunning() {
  const crash = /FATAL EXCEPTION[\s\S]{0,1500}/.exec(run(["logcat", "-d", "-b", "crash"]))?.[0];
  if (crash) throw new Error(`The app crashed:\n${crash}`);
  let pid = "";
  try {
    pid = shell("pidof", appId).trim();
  } catch {
    // pidof fails when there is no such process.
  }
  if (!pid) throw new Error("The app is no longer running.");
}

async function main() {
  run(["wait-for-device"]);
  shell("input", "keyevent", "82");
  try {
    run(["uninstall", appId]);
  } catch {
    // Not installed yet.
  }
  run(["install", apk]);
  run(["logcat", "-b", "all", "-c"]);
  openApp();

  const landing = await until("The sign-in screen", 90, () => {
    const screen = readScreen();
    return screen.includes("Sign in to continue") && screen.includes(signInLabel) && screen;
  });
  requireRunning();
  screenshot("landing-light");
  console.log("The sign-in screen is up.");

  tap(landing, "Switch to dark mode");
  const dark = await until("Dark mode", 15, () => {
    const screen = readScreen();
    return screen.includes("Switch to light mode") && screen;
  });
  screenshot("landing-dark");

  tap(dark, signInLabel);
  // A freshly started emulator can take a while to get online. Until then the app says so, and the button is tapped again.
  await until("Google's sign-in", 150, () => {
    if (googleScreens.test(run(["logcat", "-d", "-b", "events,system,main"]))) return true;
    const screen = readScreen();
    if (screen.includes("You are offline") && screen.includes(signInLabel)) {
      console.log("The emulator is not online yet. Trying again.");
      tap(screen, signInLabel);
    }
    return false;
  });
  await delay(3000);
  requireRunning();
  screenshot("google-sign-in");
  console.log("Google sign-in opened.");

  // The emulator has no Google account, so leaving Google's screen must return to the app with an explanation.
  await until("The message about a missing account", 45, () => {
    if (readScreen().includes("No Google account was chosen")) return true;
    returnToApp();
    return false;
  });
  requireRunning();
  screenshot("no-account");
  console.log("Android APK smoke test passed.");
}

main().catch((error) => {
  console.error("Android APK smoke test failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
