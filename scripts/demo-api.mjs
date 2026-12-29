import { startTestHost } from "../apps/api/scripts/test-runtime.mjs";
import { requireFreePorts } from "./demo-ports.mjs";
import { startDemoRealtime } from "./demo-realtime.mjs";

const realtimePort = 7072;

async function main() {
  await requireFreePorts([7071, realtimePort, 10010, 10011, 10012]);
  if (process.argv.includes("--port-check")) {
    console.log("The demo API ports are free.");
    return;
  }
  const realtime = await startDemoRealtime(realtimePort);
  let host;
  try {
    host = await startTestHost({ demoRealtime: realtime.connectionString });
  } catch (error) {
    await realtime.stop();
    throw error;
  }
  let stopping;
  const stop = () => stopping ??= Promise.all([host.stop(), realtime.stop()]);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { void stop(); });
  console.log("Medeula demo API: http://localhost:7071 (live updates: ws://localhost:7072). Restart this command to reset the sample data.");
  await host.exited;
  await stop();
}

await main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
