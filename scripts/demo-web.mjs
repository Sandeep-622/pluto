import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { demoPorts, requireFreePorts } from "./demo-ports.mjs";
import { demoToken, demoUsers } from "./demo-users.mjs";

const port = demoPorts.web;
const api = `http://localhost:${demoPorts.api}`;
const root = fileURLToPath(new URL("..", import.meta.url));
const web = join(root, "apps", "frontend", "web");
const out = join(web, "out");
const authKey = "pluto-google-auth-v1";
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

// Stands in for Google's sign-in script, and loads the demo's web images from the local API.
const clientScript = (token) => `(() => {
  const images = "https://images.medeula.test/";
  const local = (value) => String(value).startsWith(images) ? ${JSON.stringify(`${api}/api/demo-images/`)} + String(value).slice(images.length) : value;
  const image = HTMLImageElement.prototype;
  const setAttribute = image.setAttribute;
  image.setAttribute = function (name, value) { setAttribute.call(this, name, name === "src" ? local(value) : value); };
  const src = Object.getOwnPropertyDescriptor(image, "src");
  Object.defineProperty(image, "src", { ...src, set(value) { src.set.call(this, local(value)); } });
  let callback;
  window.google = { accounts: { id: {
    initialize(config) { callback = config.callback; },
    renderButton(parent, options) {
      const button = document.createElement("button");
      const dark = options.theme === "filled_black";
      button.type = "button";
      button.textContent = "Sign in with Google";
      button.style.cssText = "width:240px;height:40px;border-radius:4px;font:500 14px Arial,sans-serif;cursor:pointer;border:1px solid " + (dark ? "#8e918f" : "#dadce0") + ";background:" + (dark ? "#131314" : "#fff") + ";color:" + (dark ? "#e3e3e3" : "#3c4043");
      button.addEventListener("click", () => callback?.({ credential: ${JSON.stringify(token)} }));
      parent.replaceChildren(button);
    },
    disableAutoSelect() {}
  } } };
})();`;

const signInPage = (token) => `<!doctype html><title>Demo sign-in</title><script>
  localStorage.clear(); sessionStorage.clear();
  localStorage.setItem(${JSON.stringify(authKey)}, JSON.stringify({ token: ${JSON.stringify(token)} }));
  location.replace("/");
</script>`;

async function buildWeb() {
  const env = { ...process.env, NEXT_PUBLIC_API_BASE_URL: api, NEXT_PUBLIC_GOOGLE_CLIENT_ID: "demo-client-id" };
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["scripts/build.mjs"], { cwd: web, env, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", resolve);
  });
  if (code !== 0) throw new Error("The web app could not be built.");
}

const isFile = (path) => stat(path).then((value) => value.isFile(), () => false);

async function pageFile(pathname) {
  const path = normalize(join(out, decodeURIComponent(pathname)));
  if (path !== out && !path.startsWith(`${out}${sep}`)) return undefined;
  for (const candidate of [path, join(path, "index.html")]) if (await isFile(candidate)) return candidate;
  return extname(path) ? undefined : join(out, "index.html");
}

async function main() {
  await requireFreePorts([port]);
  if (!process.argv.includes("--no-build")) await buildWeb();
  const { headers: groups } = JSON.parse(await readFile(join(out, "serve.json"), "utf8").catch(() => { throw new Error("The web app is not built yet. Run bun run demo:web without --no-build."); }));
  const headers = Object.fromEntries(groups[0].headers.map(({ key, value }) => [key, value]));
  headers["Content-Security-Policy"] = headers["Content-Security-Policy"]
    .replace("connect-src 'self'", `connect-src 'self' ${api} ws://localhost:${demoPorts.realtime}`)
    .replace("img-src 'self'", `img-src 'self' ${api}`);
  headers["Cache-Control"] = "no-store";

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, `http://localhost:${port}`);
    const reply = (status, type, body) => { response.writeHead(status, { ...headers, "Content-Type": type }); response.end(body); };
    try {
      if (url.pathname === "/demo-client.js") return reply(200, types[".js"], clientScript(demoToken("demo-user")));
      if (url.pathname === "/demo-sign-in") {
        const user = url.searchParams.get("user") ?? "demo-user";
        return Object.hasOwn(demoUsers, user) ? reply(200, types[".html"], signInPage(demoToken(user))) : reply(404, types[".txt"], "Unknown demo user.");
      }
      const file = await pageFile(url.pathname);
      if (!file) return reply(404, types[".txt"], "Not found.");
      const content = await readFile(file);
      const type = types[extname(file)] ?? "application/octet-stream";
      reply(200, type, extname(file) === ".html" ? content.toString("utf8").replace(/<head[^>]*>/, (tag) => `${tag}<script src="/demo-client.js"></script>`) : content);
    } catch {
      reply(400, types[".txt"], "Bad request.");
    }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { server.close(); server.closeAllConnections(); });
  console.log(`Medeula demo web: http://localhost:${port} (needs bun run demo:api).`);
  for (const user of Object.keys(demoUsers)) console.log(`Sign in as ${user}: http://localhost:${port}/demo-sign-in?user=${user}`);
}

await main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
