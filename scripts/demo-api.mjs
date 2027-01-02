import { startTestHost } from "../apps/api/scripts/test-runtime.mjs";
import { startDemoGate } from "./demo-gate.mjs";
import { demoPorts, requireFreePorts } from "./demo-ports.mjs";
import { startDemoRealtime } from "./demo-realtime.mjs";

// With --offline-switch a test can take the server offline and back: see demo-gate.mjs.
const gated = process.argv.includes("--offline-switch");

async function main() {
  await requireFreePorts([demoPorts.api, demoPorts.realtime, ...(gated ? [demoPorts.control, demoPorts.gatedApi] : []), demoPorts.storage, demoPorts.storage + 1, demoPorts.storage + 2]);
  if (process.argv.includes("--port-check")) {
    console.log("The demo API ports are free.");
    return;
  }
  const realtime = await startDemoRealtime(demoPorts.realtime);
  let host;
  let gate;
  try {
    host = await startTestHost({ demoRealtime: realtime.connectionString, port: gated ? demoPorts.gatedApi : demoPorts.api, storagePort: demoPorts.storage, webPort: demoPorts.web });
    if (gated) gate = await startDemoGate({ port: demoPorts.api, apiPort: demoPorts.gatedApi, controlPort: demoPorts.control, setRealtimeOnline: realtime.setOnline });
  } catch (error) {
    await Promise.all([host?.stop(), realtime.stop()]);
    throw error;
  }
  let stopping;
  const stop = () => stopping ??= Promise.all([gate?.stop(), host.stop(), realtime.stop()]);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { void stop(); });
  console.log(`Medeula demo API: http://localhost:${demoPorts.api} (live updates: ws://localhost:${demoPorts.realtime}). Restart this command to reset the sample data.`);
  await host.exited;
  await stop();
}

await main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
