import { once } from "node:events";
import http from "node:http";
import net from "node:net";

/**
 * Stands in front of the demo API so that a test can cut the connection without losing the server's data, as airplane
 * mode would. POST /offline on the control port drops open connections and refuses new ones until POST /online.
 */
export async function startDemoGate({ port, apiPort, controlPort, setRealtimeOnline }) {
  const sockets = new Set();
  let server;

  async function setOnline(online) {
    if (online === Boolean(server)) return;
    setRealtimeOnline(online);
    if (online) {
      server = net.createServer((phone) => {
        const api = net.connect(apiPort, "127.0.0.1");
        for (const [socket, other] of [[phone, api], [api, phone]]) {
          sockets.add(socket);
          socket.on("error", () => other.destroy());
          socket.on("close", () => { sockets.delete(socket); other.destroy(); });
        }
        phone.pipe(api).pipe(phone);
      });
      server.listen(port, "127.0.0.1");
      await once(server, "listening");
    } else {
      const closed = once(server, "close");
      server.close();
      server = undefined;
      for (const socket of sockets) socket.destroy();
      await closed;
    }
  }

  const control = http.createServer(async (request, response) => {
    const online = { "/online": true, "/offline": false }[request.url];
    if (request.method !== "POST" || online === undefined) {
      response.writeHead(404).end();
      return;
    }
    await setOnline(online);
    console.log(`The demo server is ${online ? "online" : "offline"}.`);
    response.writeHead(204).end();
  });

  await setOnline(true);
  control.listen(controlPort, "127.0.0.1");
  await once(control, "listening");
  return {
    async stop() {
      await setOnline(false);
      control.close();
      control.closeAllConnections();
    }
  };
}
