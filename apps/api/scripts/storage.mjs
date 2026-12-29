import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import net from "node:net";
import { stopChild } from "./process.mjs";

export async function startLocalStorage(folder, firstPort = 10010) {
  const ports = [firstPort, firstPort + 1, firstPort + 2];
  for (const port of ports) {
    await new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once("error", () => reject(new Error(`Local storage port ${port} is already in use. Stop that preview before starting Medeula.`)));
      server.listen(port, "127.0.0.1", () => server.close(resolve));
    });
  }
  const account = "plutolocal";
  const key = randomBytes(64).toString("base64");
  const env = Object.fromEntries(["PATH", "SystemRoot", "WINDIR", "TEMP", "TMP", "USERPROFILE", "HOME"].filter((name) => process.env[name]).map((name) => [name, process.env[name]]));
  const child = spawn(process.execPath, [fileURLToPath(new URL("../node_modules/azurite/dist/src/azurite.js", import.meta.url)), "--silent", "--location", folder, "--blobHost", "127.0.0.1", "--blobPort", String(ports[0]), "--queueHost", "127.0.0.1", "--queuePort", String(ports[1]), "--tableHost", "127.0.0.1", "--tablePort", String(ports[2]), "--skipApiVersionCheck"], { env: { ...env, AZURITE_ACCOUNTS: `${account}:${key}` }, stdio: ["ignore", "pipe", "pipe"] });
  let logs = "";
  let failure;
  child.stdout.on("data", (value) => { logs = (logs + value).slice(-6000); });
  child.stderr.on("data", (value) => { logs = (logs + value).slice(-6000); });
  child.on("error", (error) => { failure = error; });
  let stopping;
  const stop = () => stopping ??= stopChild(child);
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try {
    let ready = false;
    for (let attempt = 0; attempt < 240; attempt++) {
      if (failure) throw failure;
      if (child.exitCode !== null) throw new Error(`Local storage emulator exited: ${logs}`);
      const responses = await Promise.all(ports.map((port) => fetch(`http://127.0.0.1:${port}/`, { method: "HEAD", signal: AbortSignal.timeout(700) }).catch((error) => {
        if (error instanceof TypeError || error.name === "TimeoutError") return undefined;
        throw error;
      })));
      if (responses.every((response) => response?.headers.get("server")?.startsWith("Azurite-"))) { ready = true; break; }
      await delay(250);
    }
    if (!ready) throw new Error(`Local storage emulator did not become ready: ${logs}`);
    const connectionString = `DefaultEndpointsProtocol=http;AccountName=${account};AccountKey=${key};BlobEndpoint=http://127.0.0.1:${ports[0]}/${account};QueueEndpoint=http://127.0.0.1:${ports[1]}/${account};TableEndpoint=http://127.0.0.1:${ports[2]}/${account}`;
    console.log(`Project-local storage emulator ready on ports ${ports[0]}-${ports[2]}; Azure host storage is not used.`);
    return { connectionString, stop, exited };
  } catch (error) { await stop(); throw error; }
}
