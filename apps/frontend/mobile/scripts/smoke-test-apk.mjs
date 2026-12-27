import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const apkPath = args.find((arg) => !arg.startsWith("--"));
const outDirIndex = args.indexOf("--out-dir");
const outDir = resolve(outDirIndex !== -1 && args[outDirIndex + 1] ? args[outDirIndex + 1] : "/tmp/apk-smoke");

if (!apkPath || !existsSync(apkPath)) {
  console.error("Usage: node scripts/smoke-test-apk.mjs <path-to-apk> [--out-dir <dir>]");
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

const pkg = "com.medeula.app";
const adb = (adbArgs, options = {}) =>
  execFileSync("adb", adbArgs, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], ...options });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function dumpUiXml() {
  adb(["shell", "uiautomator", "dump", "/sdcard/window_dump.xml"]);
  return adb(["shell", "cat", "/sdcard/window_dump.xml"]);
}

function findNodeCenter(xml, matcher) {
  const nodeRegex = /<node\b[^>]*>/g;
  for (const match of xml.matchAll(nodeRegex)) {
    const tag = match[0];
    if (!matcher(tag)) continue;
    const bounds = tag.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (!bounds) continue;
    const [, x1, y1, x2, y2] = bounds.map(Number);
    return { x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2) };
  }
  return null;
}

function captureScreenshot(name) {
  const png = execFileSync("adb", ["exec-out", "screencap", "-p"], {
    maxBuffer: 20 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });
  const target = resolve(outDir, name);
  writeFileSync(target, png);
  return target;
}

function assertProcessAlive() {
  const pid = adb(["shell", "pidof", pkg]).trim();
  if (!pid) throw new Error(`App process ${pkg} is not running.`);
  return pid;
}

async function main() {
  console.log(`Smoke-testing APK: ${apkPath}`);
  adb(["wait-for-device"]);
  adb(["shell", "input", "keyevent", "82"]); // dismiss lockscreen if present
  adb(["logcat", "-c"]);

  try {
    adb(["uninstall", pkg]);
  } catch {
    // Package may not be installed yet.
  }

  console.log("Installing APK...");
  adb(["install", "-r", apkPath]);

  console.log("Launching MainActivity...");
  const startOutput = adb(["shell", "am", "start", "-W", "-n", `${pkg}/.MainActivity`]);
  if (!startOutput.includes("Status: ok")) {
    throw new Error(`MainActivity failed to start:\n${startOutput}`);
  }

  let uiXml = "";
  let rendered = false;
  for (let attempt = 1; attempt <= 15; attempt++) {
    await sleep(1000);
    try {
      uiXml = dumpUiXml();
      if (uiXml.includes("Sign in to continue") && uiXml.includes("Sign in with Google")) {
        rendered = true;
        break;
      }
    } catch {
      // UI Automator can transiently fail while the WebView is still attaching.
    }
  }

  if (!rendered) {
    captureScreenshot("failure.png");
    throw new Error(
      `Landing UI did not render expected text ("Sign in to continue" and "Sign in with Google") within 15s.`
    );
  }

  const pid = assertProcessAlive();
  const lightPath = captureScreenshot("landing-light.png");
  console.log(`Landing UI rendered (PID ${pid}). Saved ${lightPath}`);

  // Toggle dark mode if the toggle button is present.
  const darkToggle = findNodeCenter(uiXml, (tag) => /(?:text|content-desc)="Switch to dark mode"/i.test(tag));
  if (darkToggle) {
    adb(["shell", "input", "tap", String(darkToggle.x), String(darkToggle.y)]);
    await sleep(1000);
    const darkPath = captureScreenshot("landing-dark.png");
    console.log(`Toggled dark mode. Saved ${darkPath}`);
  }

  // Tap native Google Sign-In button and verify Android Credential Manager launches.
  const signInBtn = findNodeCenter(uiXml, (tag) => /text="Sign in with Google"/i.test(tag));
  if (!signInBtn) {
    throw new Error('Could not locate "Sign in with Google" button bounds in UI hierarchy.');
  }

  adb(["logcat", "-c"]);
  adb(["shell", "input", "tap", String(signInBtn.x), String(signInBtn.y)]);
  await sleep(3000);

  const logs = adb(["logcat", "-d"]);
  const fatalMatch = logs.match(/FATAL EXCEPTION[\s\S]{0,400}/);
  if (fatalMatch) {
    captureScreenshot("crash.png");
    throw new Error(`App crashed during smoke test:\n${fatalMatch[0]}`);
  }

  const launchedNativeGoogle =
    /CredentialSelectorActivity|GoogleSignInActivity|PreAddAccountActivity/i.test(logs);
  if (!launchedNativeGoogle) {
    captureScreenshot("signin-unexpected.png");
    throw new Error("Tapping 'Sign in with Google' did not launch Android Credential Manager / Google Sign-In.");
  }

  console.log("Verified native Google Sign-In launches Android Credential Manager without crashing.");
  console.log("Android APK smoke test PASSED.");
}

main().catch((error) => {
  console.error("Android APK smoke test FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
