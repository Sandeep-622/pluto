// Steps that the Android test scripts share. Each one drives a phone or emulator through adb.
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

/** Without an id, adb uses the only connected device. */
export function androidDevice(appId, id) {
  const run = (args) => execFileSync("adb", [...(id ? ["-s", id] : []), ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  const shell = (...args) => run(["shell", ...args]);

  function readScreen() {
    try {
      shell("uiautomator", "dump", "/sdcard/window_dump.xml");
      return shell("cat", "/sdcard/window_dump.xml");
    } catch {
      // The dump fails while the screen is still moving.
      return "";
    }
  }

  async function until(description, seconds, find) {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await delay(1000)) {
      const found = find();
      if (found) return found;
    }
    // A crash or a freeze explains more than the text that is missing.
    requireRunning();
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
    const problem = findProblem(run(["logcat", "-d", "-b", "events", "-s", "am_crash", "am_anr"]), appId);
    if (problem === "crash") throw new Error(`The app crashed:\n${run(["logcat", "-d", "-b", "crash"]).slice(-4000)}`);
    if (problem === "freeze") throw new Error("The app stopped responding.");
    let pid = "";
    try {
      pid = shell("pidof", appId).trim();
    } catch {
      // pidof fails when there is no such process.
    }
    if (!pid) throw new Error("The app is no longer running.");
  }

  return {
    run, shell, readScreen, until, tap, requireRunning,
    openApp: () => shell("am", "start", "-n", `${appId}/.MainActivity`)
  };
}

/** Finds the first crash or freeze of this app in Android's event log. Problems of other apps do not count. */
export function findProblem(events, appId) {
  for (const line of events.split("\n")) {
    const [, event, details] = /\bam_(crash|anr)\s*:\s*\[(.*)/.exec(line) ?? [];
    if (details?.split(",")[2] === appId) return event === "crash" ? "crash" : "freeze";
  }
  return null;
}
