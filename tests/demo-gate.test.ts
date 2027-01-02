import { once } from "node:events";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { afterEach, expect, it } from "vitest";
import { startDemoGate } from "../scripts/demo-gate.mjs";

const stops: (() => Promise<void>)[] = [];
afterEach(async () => { for (const stop of stops.splice(0).reverse()) await stop(); });

async function freePort() {
  const server = net.createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, "close");
  return port;
}

it("cuts open connections, refuses new ones, and keeps the server and its data", async () => {
  let visits = 0;
  const api = http.createServer((request, response) => {
    visits += 1;
    if (request.url === "/slow") response.write("started");
    else response.end(String(visits));
  }).listen(0, "127.0.0.1");
  await once(api, "listening");
  stops.push(async () => { api.closeAllConnections(); api.close(); });
  const [port, controlPort] = [await freePort(), await freePort()];
  const realtime: boolean[] = [];
  const gate = await startDemoGate({ port, apiPort: (api.address() as AddressInfo).port, controlPort, setRealtimeOnline: (online) => { realtime.push(online); } });
  stops.push(gate.stop);
  const visit = (path = "/") => fetch(`http://127.0.0.1:${port}${path}`).then((response) => response.text());
  const turn = (state: string) => fetch(`http://127.0.0.1:${controlPort}/${state}`, { method: "POST" }).then(({ status }) => status);

  expect(await visit()).toBe("1");
  const slow = await fetch(`http://127.0.0.1:${port}/slow`);
  expect(await turn("offline")).toBe(204);
  await expect(slow.text()).rejects.toThrow();
  await expect(visit()).rejects.toThrow();
  expect(await turn("online")).toBe(204);
  expect(await visit()).toBe("3");
  expect(realtime).toEqual([true, false, true]);
  expect(await turn("sideways")).toBe(404);
});
