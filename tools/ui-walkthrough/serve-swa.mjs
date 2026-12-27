// Local stand-in for Azure Static Web Apps, used for Lighthouse and walkthrough checks.
// - serves an exported Next.js site (out/) with staticwebapp.config.json globalHeaders and routes
// - brotli/gzip compression, navigationFallback to /index.html
// - proxies /api/* to the production backend so the page is same-origin (no CORS)
// Usage: node serve-swa.mjs <outDir> <port> [upstreamOrigin]
import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { brotliCompressSync, gzipSync, constants as zc } from "node:zlib";
import path from "node:path";

const [root, portArg, upstream = "https://pluto-backend-fnc-app.azurewebsites.net"] = process.argv.slice(2);
const port = Number(portArg);
const config = JSON.parse(await readFile(path.join(root, "staticwebapp.config.json"), "utf8"));
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2",
  ".woff": "font/woff", ".png": "image/png", ".ico": "image/x-icon", ".webp": "image/webp", ".jpg": "image/jpeg", ".map": "application/json"
};

function headersFor(urlPath) {
  const h = { ...(config.globalHeaders ?? {}) };
  for (const r of config.routes ?? []) {
    const hit = r.route.endsWith("*") ? urlPath.startsWith(r.route.slice(0, -1)) : urlPath === r.route;
    if (hit) Object.assign(h, r.headers);
  }
  return h;
}

async function sendFile(res, filePath, urlPath, status, acceptEncoding) {
  const mime = MIME[path.extname(filePath)] ?? "application/octet-stream";
  let body = await readFile(filePath);
  const headers = { ...headersFor(urlPath), "Content-Type": mime, Vary: "Accept-Encoding" };
  const compressible = /^(text\/|application\/(javascript|json)|image\/svg\+xml)/.test(mime);
  if (compressible && /\bbr\b/.test(acceptEncoding)) {
    headers["Content-Encoding"] = "br";
    body = brotliCompressSync(body, { params: { [zc.BROTLI_PARAM_QUALITY]: 5 } });
  } else if (compressible && /\bgzip\b/.test(acceptEncoding)) {
    headers["Content-Encoding"] = "gzip";
    body = gzipSync(body);
  }
  headers["Content-Length"] = body.length;
  res.writeHead(status, headers);
  res.end(body);
}

async function proxy(req, res, url) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (["host", "origin", "referer", "connection", "accept-encoding", "content-length"].includes(k)) continue;
    headers[k] = v;
  }
  const upstreamRes = await fetch(upstream + url.pathname + url.search, {
    method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined
  });
  const buf = Buffer.from(await upstreamRes.arrayBuffer());
  const out = {};
  upstreamRes.headers.forEach((v, k) => {
    if (!["content-encoding", "transfer-encoding", "connection", "content-length"].includes(k)) out[k] = v;
  });
  out["content-length"] = buf.length;
  res.writeHead(upstreamRes.status, out);
  res.end(buf);
}

// Optional TLS: TLS_CERT and TLS_KEY (PEM paths). Used when the browser maps the production hostname to this server.
const tls = process.env.TLS_CERT && process.env.TLS_KEY
  ? { cert: readFileSync(process.env.TLS_CERT), key: readFileSync(process.env.TLS_KEY) }
  : null;
const create = (handler) => (tls ? https.createServer(tls, handler) : http.createServer(handler));
const server = create(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const p = decodeURIComponent(url.pathname);
    const ae = req.headers["accept-encoding"] ?? "";
    if (p.startsWith("/api/")) return await proxy(req, res, url);
    const filePath = path.join(root, p.endsWith("/") ? `${p}index.html` : p);
    if (!filePath.startsWith(root)) { res.writeHead(403).end(); return; }
    const st = await stat(filePath).catch(() => null);
    if (st?.isFile()) return await sendFile(res, filePath, p, 200, ae);
    if (req.method === "GET" && !p.startsWith("/_next/") && !path.extname(p)) {
      return await sendFile(res, path.join(root, "index.html"), "/index.html", 200, ae);
    }
    return await sendFile(res, path.join(root, "404.html"), p, 404, ae);
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain" }).end(String(err?.message ?? err));
  }
});
server.listen(port, "127.0.0.1", () => console.log(`serving ${root} on http://127.0.0.1:${port} (api -> ${upstream})`));
