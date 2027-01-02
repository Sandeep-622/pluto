import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";

const subprotocol = "json.webpubsub.azure.v1";
const maxFrameBytes = 1_048_576;

function encodeFrame(opcode, payload = Buffer.alloc(0)) {
  const length = payload.length;
  let header;
  if (length < 126) header = Buffer.from([0x80 | opcode, length]);
  else if (length < 65536) { header = Buffer.alloc(4); header.writeUInt8(0x80 | opcode, 0); header.writeUInt8(126, 1); header.writeUInt16BE(length, 2); }
  else { header = Buffer.alloc(10); header.writeUInt8(0x80 | opcode, 0); header.writeUInt8(127, 1); header.writeBigUInt64BE(BigInt(length), 2); }
  return Buffer.concat([header, payload]);
}

/** Reads one client frame. Returns undefined until the whole frame has arrived. */
function decodeFrame(buffer) {
  if (buffer.length < 2) return undefined;
  let length = buffer[1] & 0x7f;
  let offset = 2;
  if (length === 126) { if (buffer.length < 4) return undefined; length = buffer.readUInt16BE(2); offset = 4; }
  else if (length === 127) { if (buffer.length < 10) return undefined; length = Number(buffer.readBigUInt64BE(2)); offset = 10; }
  if (!(buffer[1] & 0x80) || length > maxFrameBytes) throw new Error("Invalid client frame.");
  const end = offset + 4 + length;
  if (buffer.length < end) return undefined;
  const mask = buffer.subarray(offset, offset + 4);
  const payload = Buffer.from(buffer.subarray(offset + 4, end));
  for (let index = 0; index < length; index++) payload[index] ^= mask[index % 4];
  return { final: Boolean(buffer[0] & 0x80), opcode: buffer[0] & 0x0f, payload, rest: buffer.subarray(end) };
}

/** A local stand-in for the parts of Azure Web PubSub that the API and the group chat client use. */
export async function startDemoRealtime(port) {
  const key = randomBytes(32).toString("base64");
  const clients = new Set();
  let online = true;

  function verify(token) {
    const [header, body, signature] = (token ?? "").split(".");
    if (!header || !body || !signature) return undefined;
    const expected = createHmac("sha256", key).update(`${header}.${body}`).digest();
    const actual = Buffer.from(signature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return claims.exp * 1000 > Date.now() ? claims : undefined;
  }

  const server = http.createServer(async (request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    const finish = (status) => { response.writeHead(status); response.end(); };
    if (!verify(request.headers.authorization?.replace(/^Bearer /, ""))) return finish(401);
    const send = /^\/api\/hubs\/[^/]+\/groups\/([^/]+)\/:send$/.exec(path);
    if (send && request.method === "POST") {
      const group = decodeURIComponent(send[1]);
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      for (const client of clients) if (client.groups.has(group)) client.send({ type: "message", from: "server", group, dataType: "json", data });
      return finish(202);
    }
    const remove = /^\/api\/hubs\/[^/]+\/users\/([^/]+)\/groups\/([^/]+)$/.exec(path);
    if (remove && request.method === "DELETE") {
      const [user, group] = remove.slice(1).map(decodeURIComponent);
      for (const client of clients) if (client.userId === user) client.groups.delete(group);
      return finish(204);
    }
    return finish(404);
  });

  server.on("upgrade", (request, socket) => {
    socket.on("error", () => socket.destroy());
    if (!online) return socket.destroy();
    const url = new URL(request.url, "http://localhost");
    const claims = verify(url.searchParams.get("access_token"));
    const offered = (request.headers["sec-websocket-protocol"] ?? "").split(",").map((value) => value.trim());
    const accept = request.headers["sec-websocket-key"];
    if (!claims || !accept || !url.pathname.startsWith("/client/hubs/") || !offered.includes(subprotocol)) {
      socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      return;
    }
    const digest = createHash("sha1").update(`${accept}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${digest}\r\nSec-WebSocket-Protocol: ${subprotocol}\r\n\r\n`);
    const client = { userId: claims.sub, groups: new Set(), socket, send: (value) => { if (socket.writable) socket.write(encodeFrame(1, Buffer.from(JSON.stringify(value)))); } };
    clients.add(client);
    socket.on("close", () => clients.delete(client));
    client.send({ type: "system", event: "connected", userId: claims.sub, connectionId: randomBytes(8).toString("hex") });

    const handle = (message) => {
      if (message.type === "ping") return client.send({ type: "pong" });
      if (message.type !== "joinGroup" && message.type !== "leaveGroup") return;
      const allowed = claims.role?.includes(`webpubsub.joinLeaveGroup.${message.group}`) === true;
      if (allowed && message.type === "joinGroup") client.groups.add(message.group);
      if (allowed && message.type === "leaveGroup") client.groups.delete(message.group);
      if (message.ackId !== undefined) client.send({ type: "ack", ackId: message.ackId, success: allowed, ...(allowed ? {} : { error: { name: "Forbidden", message: "This group is not allowed." } }) });
    };
    let pending = Buffer.alloc(0);
    let parts = [];
    socket.on("data", (chunk) => {
      try {
        pending = Buffer.concat([pending, chunk]);
        let frame;
        while ((frame = decodeFrame(pending))) {
          pending = frame.rest;
          if (frame.opcode === 8) { socket.end(encodeFrame(8, frame.payload)); return; }
          if (frame.opcode === 9) { socket.write(encodeFrame(10, frame.payload)); continue; }
          if (frame.opcode > 2) continue;
          parts.push(frame.payload);
          if (!frame.final) continue;
          const text = Buffer.concat(parts).toString("utf8");
          parts = [];
          handle(JSON.parse(text));
        }
      } catch { socket.destroy(); }
    });
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    connectionString: `Endpoint=http://localhost:${port};AccessKey=${key};Version=1.0;`,
    /** Offline, phones are disconnected and cannot come back. The API can still send, as it could to the real service. */
    setOnline(value) {
      online = value;
      if (!online) for (const client of clients) client.socket.destroy();
    },
    async stop() {
      for (const client of clients) client.socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    }
  };
}
