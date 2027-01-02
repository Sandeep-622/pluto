import { QueueServiceClient } from "@azure/storage-queue";
import type { HttpFunctionOptions, HttpHandler, InvocationContext, StorageQueueFunctionOptions, TimerFunctionOptions } from "@azure/functions";
import http from "node:http";
import { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";

/*
 * Stands in for the Azure Functions host in the demo. The build swaps it for @azure/functions, so the same functions run
 * in one small Node process. The real host needs 1.5 GB of tools, which is too much for the machines that test the phone
 * apps. `bun run test:host` tests the functions in the real host.
 */
const routes: { pattern: RegExp; names: string[]; methods: string[]; handler: HttpHandler }[] = [];
const context = {} as InvocationContext;

// "rooms/{id}/members/{memberId?}" becomes an expression with one group for each name.
function compile(route: string) {
  const names: string[] = [];
  const source = route.split("/").map((segment) => {
    const [, name, optional] = /^\{(\w+)(\?)?\}$/.exec(segment) ?? [];
    if (!name) return `/${segment}`;
    names.push(name);
    return optional ? "(?:/([^/]+))?" : "/([^/]+)";
  });
  return { pattern: new RegExp(`^/api${source.join("")}$`), names };
}

export const app = {
  setup() {},
  http(_name: string, { route = _name, methods = [], handler }: HttpFunctionOptions) {
    routes.push({ ...compile(route), methods, handler });
  },
  timer(_name: string, { handler }: TimerFunctionOptions) {
    void (async () => {
      for (;;) {
        await delay(2000);
        await Promise.resolve(handler({} as never, context)).catch((error) => console.error(error));
      }
    })();
  },
  storageQueue(_name: string, { queueName, connection, handler }: StorageQueueFunctionOptions) {
    const queue = QueueServiceClient.fromConnectionString(process.env[connection] ?? "").getQueueClient(queueName);
    void (async () => {
      await queue.createIfNotExists();
      for (;;) {
        const { receivedMessageItems: [message] } = await queue.receiveMessages({ visibilityTimeout: 30 });
        if (!message) {
          await delay(500);
          continue;
        }
        try {
          await handler(JSON.parse(Buffer.from(message.messageText, "base64").toString("utf8")), context);
          await queue.deleteMessage(message.messageId, message.popReceipt);
        } catch (error) {
          // The message becomes visible again after 30 seconds, as in the real host.
          console.error(error);
        }
      }
    })();
  }
};

async function answer(incoming: http.IncomingMessage, outgoing: http.ServerResponse) {
  const url = new URL(incoming.url ?? "/", `http://${incoming.headers.host}`);
  const method = incoming.method ?? "GET";
  const match = routes.filter(({ methods }) => methods.includes(method as never)).map((route) => ({ ...route, found: route.pattern.exec(url.pathname) })).find(({ found }) => found);
  if (!match?.found) {
    outgoing.writeHead(404).end();
    return;
  }
  const { found, names, handler } = match;
  const params = Object.fromEntries(names.flatMap((name, index) => (found[index + 1] === undefined ? [] : [[name, decodeURIComponent(found[index + 1])]])));
  const body = method === "GET" ? undefined : Readable.toWeb(incoming);
  const request = new Request(url, { method, headers: new Headers(incoming.headers as Record<string, string>), body, duplex: "half" } as RequestInit);
  const result = await handler(Object.assign(request, { params, query: url.searchParams }) as never, context) as { status?: number; headers?: HeadersInit; body?: BodyInit; jsonBody?: unknown };
  const headers = new Headers(result.headers);
  if (result.jsonBody !== undefined && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = new Response(result.jsonBody === undefined ? result.body : JSON.stringify(result.jsonBody), { status: result.status ?? 200, headers });
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  // Like the real host, it does not tell the function when the phone closes the connection.
  const chunks = response.body ? Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]) : [];
  for await (const chunk of chunks) if (!outgoing.destroyed) outgoing.write(chunk);
  outgoing.end();
}

http.createServer((incoming, outgoing) => {
  answer(incoming, outgoing).catch((error) => {
    console.error(error);
    if (!outgoing.headersSent) outgoing.writeHead(500);
    outgoing.end();
  });
}).listen(Number(process.env.PORT), "127.0.0.1");
