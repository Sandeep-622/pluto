import { copyFile, cp, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { apiUrl } from "../../../../packages/shared/src/api.ts";
import { googleClientId } from "../src/lib/auth.ts";

// This script runs with the web app as its working directory, so `out/` and `.env.local` are web-relative.
const requireHere = createRequire(import.meta.url);
const packageRoot = (name) => dirname(requireHere.resolve(`${name}/package.json`));

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const apiOrigin = new URL(apiUrl("health")).origin;
googleClientId();
const code = await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [join(packageRoot("next"), "dist", "bin", "next"), "build"], { stdio: "inherit" });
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
const pdfjs = packageRoot("pdfjs-dist");
await copyFile(join(pdfjs, "build", "pdf.worker.min.mjs"), "out/case-pdf.worker.min.mjs");
await copyFile(join(pdfjs, "LICENSE"), "out/case-pdf-license.txt");
await cp(join(pdfjs, "standard_fonts"), "out/case-pdf-fonts", { recursive: true });
