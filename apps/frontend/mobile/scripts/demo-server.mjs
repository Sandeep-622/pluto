// Starts the demo server for a test and connects Android phones to it.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { demoPorts } from "../../../../scripts/demo-ports.mjs";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../..");

/**
 * The app always calls 7071 on Android. The live updates use the address the server gives, which has the real port.
 * Without an id, adb uses the only connected device.
 */
export function connectAndroid(id) {
  const adb = (...args) => execFileSync("adb", [...(id ? ["-s", id] : []), ...args], { timeout: 60_000 });
  // An emulator that lost its connection takes a moment to come back.
  adb("wait-for-device");
  for (const [from, to] of [[7071, demoPorts.api], [demoPorts.realtime, demoPorts.realtime]]) adb("reverse", `tcp:${from}`, `tcp:${to}`);
}

/** Whether adb has lost the phone since connectAndroid. The ports are then gone too, and with them the app's server. */
export function lostAndroid(id) {
  try {
    return !execFileSync("adb", ["-s", id, "reverse", "--list"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).includes("tcp:7071");
  } catch {
    return true;
  }
}

/** Resolves to the function that stops the server. */
export async function startDemoServer(...options) {
  const server = spawn(process.execPath, [join(root, "scripts/demo-api.mjs"), ...options], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((done, fail) => {
    let output = "";
    const read = (data) => {
      output += data;
      if (output.includes("Medeula demo API:")) done();
    };
    server.stdout.on("data", read);
    server.stderr.on("data", read);
    server.once("exit", () => fail(new Error(`The demo server stopped.\n${output}`)));
  });
  return async () => {
    if (server.exitCode !== null || server.signalCode !== null) return;
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  };
}
