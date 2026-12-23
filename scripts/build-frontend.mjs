import { copyFile, cp, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { apiUrl } from "../src/lib/api.ts";
import { googleClientId } from "../src/lib/auth.ts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const apiOrigin = new URL(apiUrl("health")).origin;
googleClientId();
const code = await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "build"], { stdio: "inherit" });
  child.on("error", reject);
  child.on("exit", resolve);
});
if (code !== 0) process.exit(code ?? 1);
const swaConfig = JSON.parse(await readFile("staticwebapp.config.json", "utf8"));
const csp = swaConfig.globalHeaders?.["Content-Security-Policy"];
if (typeof csp === "string") {
  swaConfig.globalHeaders["Content-Security-Policy"] = csp.replace(
    /connect-src\s+[^;]+/,
    `connect-src 'self' ${apiOrigin} https://accounts.google.com wss://*.webpubsub.azure.com`
  );
}
await writeFile("out/staticwebapp.config.json", `${JSON.stringify(swaConfig, null, 2)}\n`);
const serveConfig = JSON.parse(await readFile("scripts/serve-static.json", "utf8"));
serveConfig.headers = [{
  source: "**",
  headers: Object.entries(swaConfig.globalHeaders).map(([key, value]) => ({ key, value }))
}];
await writeFile("out/serve.json", `${JSON.stringify(serveConfig, null, 2)}\n`);
await copyFile("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "out/case-pdf.worker.min.mjs");
await copyFile("node_modules/pdfjs-dist/LICENSE", "out/case-pdf-license.txt");
await cp("node_modules/pdfjs-dist/standard_fonts", "out/case-pdf-fonts", { recursive: true });
