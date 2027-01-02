// Installs the release APK on the only connected emulator and checks that it starts, draws the sign-in screen, and gets an
// answer from Google. Run: node scripts/smoke-test-apk.mjs <apk> [--record <folder>]
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { androidDevice } from "./android-device.mjs";
import { recordTest } from "./screen-recording.mjs";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { record: { type: "string" } } });
const apk = positionals[0];
if (!apk || !existsSync(apk)) {
  console.error("Usage: node scripts/smoke-test-apk.mjs <apk> [--record <folder>]");
  process.exit(1);
}

const appId = "com.medeula.app";
const signInLabel = "Sign in with Google";
// Google's own screens: the account sheet, the sign-in dialog, and the one that adds an account to the phone.
const googleScreens = /CredentialSelectorActivity|GoogleSignInActivity|AssistedSignInActivity|PreAddAccountActivity|AddAccountActivity|MinuteMaidActivity/;
const { run, shell, readScreen, until, tap, requireRunning, openApp } = androidDevice(appId);

// The activity in front, such as "com.medeula.app/.MainActivity", or "" while one screen replaces another. Unlike the
// screen dump, this also works while something on the screen is moving.
function frontActivity() {
  return /topResumedActivity=ActivityRecord\{\S+ \S+ (\S+)/.exec(shell("dumpsys", "activity", "activities"))?.[1] ?? "";
}

// Presses Back only while another screen covers the app. One Back too many would close the app, so it is opened again
// if that happens.
function returnToApp() {
  const front = frontActivity();
  if (!front || front.startsWith(`${appId}/`)) return;
  if (/launcher/i.test(front)) openApp();
  else shell("input", "keyevent", "4");
}

async function smokeTest() {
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
  console.log("The sign-in screen is up.");

  tap(landing, "Switch to dark mode");
  const dark = await until("Dark mode", 15, () => {
    const screen = readScreen();
    return screen.includes("Switch to light mode") && screen;
  });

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
  console.log("Google sign-in opened.");

  // The emulator has no Google account, so leaving Google's screen must return to the app with an explanation.
  await until("The message about a missing account", 45, () => {
    if (readScreen().includes("No Google account was chosen")) return true;
    returnToApp();
    return false;
  });
  requireRunning();
  console.log("Android APK smoke test passed.");
  return { passed: true };
}

recordTest({ phone: { platform: "android" }, folder: values.record, video: "android-smoke-test", test: "smoke-test" }, smokeTest).catch((error) => {
  console.error("Android APK smoke test failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
