import { startTestHost } from "../apps/api/scripts/test-runtime.mjs";
import { demoPorts, requireFreePorts } from "./demo-ports.mjs";
import { startDemoRealtime } from "./demo-realtime.mjs";

async function main() {
  await requireFreePorts([demoPorts.api, demoPorts.realtime, demoPorts.storage, demoPorts.storage + 1, demoPorts.storage + 2]);
  if (process.argv.includes("--port-check")) {
    console.log("The demo API ports are free.");
    return;
  }
  const realtime = await startDemoRealtime(demoPorts.realtime);
  let host;
  try {
    host = await startTestHost({ demoRealtime: realtime.connectionString, port: demoPorts.api, storagePort: demoPorts.storage, webPort: demoPorts.web });
  } catch (error) {
    await realtime.stop();
    throw error;
  }
  let stopping;
  const stop = () => stopping ??= Promise.all([host.stop(), realtime.stop()]);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { void stop(); });
  console.log(`Medeula demo API: http://localhost:${demoPorts.api} (live updates: ws://localhost:${demoPorts.realtime}). Restart this command to reset the sample data.`);
  await host.exited;
  await stop();
}

await main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
