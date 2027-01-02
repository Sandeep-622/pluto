import net from "node:net";

// DEMO_PORT_OFFSET moves every port, so a second demo can run beside the first.
const offset = Number(process.env.DEMO_PORT_OFFSET ?? 0);
if (!Number.isInteger(offset) || offset < 0 || offset > 50_000) throw new Error("DEMO_PORT_OFFSET must be a whole number from 0 to 50000.");
export const demoPorts = { web: 3201 + offset, api: 7071 + offset, realtime: 7072 + offset, control: 7073 + offset, gatedApi: 7074 + offset, storage: 10010 + offset };

function answers(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const finish = (busy) => { socket.destroy(); resolve(busy); };
    socket.setTimeout(700, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

/** Connects instead of binding: macOS lets a loopback bind succeed while another program holds the port on all addresses. */
export async function requireFreePorts(ports) {
  const busy = [];
  for (const port of ports) if (await answers(port, "127.0.0.1") || await answers(port, "::1")) busy.push(port);
  if (busy.length) {
    throw new Error(`${busy.length > 1 ? `Ports ${busy.join(", ")} are` : `Port ${busy[0]} is`} already in use. Stop that program (find it with: lsof -nP -iTCP:${busy[0]} -sTCP:LISTEN), then try again.`);
  }
}
