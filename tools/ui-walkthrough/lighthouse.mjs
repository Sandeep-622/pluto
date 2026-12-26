// Programmatic Lighthouse runs (desktop and mobile), optionally mapping the production hostname to a local HTTPS build.
// Usage: node lighthouse.mjs <label> <runs> [url] [mapTo]
//   mapTo example: 127.0.0.1:3443 (Chrome --host-resolver-rules). Needed because the Google sign-in origin is authorized only for production.
import { mkdirSync, appendFileSync, writeFileSync } from "node:fs";
import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";
import desktopConfig from "lighthouse/core/config/desktop-config.js";

const [label, runsArg = "3", url = "https://icy-bay-09003b400.8.azurestaticapps.net/", mapTo = ""] = process.argv.slice(2);
if (!label) throw new Error("usage: lighthouse.mjs <label> <runs> [url] [mapTo]");
const runs = Number(runsArg);
const OUT = process.env.UI_OUT ?? decodeURIComponent(new URL("./.out", import.meta.url).pathname);
const out = `${OUT}/lighthouse/${label}`;
mkdirSync(out, { recursive: true });
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const host = new URL(url).host;
const flags = ["--headless=new", "--no-sandbox", "--ignore-certificate-errors"];
if (mapTo) flags.push(`--host-resolver-rules=MAP ${host} ${mapTo}`);
const log = (line) => appendFileSync(`${out}/run.log`, `${line}\n`);

for (const formFactor of ["desktop", "mobile"]) {
  for (let i = 1; i <= runs; i++) {
    const chrome = await chromeLauncher.launch({ chromePath: CHROME, chromeFlags: flags });
    try {
      const options = {
        port: chrome.port,
        output: "json",
        logLevel: "error",
        onlyCategories: ["performance", "accessibility", "best-practices", "seo"]
      };
      const result = await lighthouse(url, options, formFactor === "desktop" ? desktopConfig : undefined);
      writeFileSync(`${out}/${formFactor}-${i}.json`, JSON.stringify(result.lhr, null, 2));
      const scores = Object.fromEntries(Object.entries(result.lhr.categories).map(([k, v]) => [k, Math.round((v.score ?? 0) * 100)]));
      log(`${label} ${formFactor} run ${i} ok ${JSON.stringify(scores)}`);
    } catch (error) {
      log(`${label} ${formFactor} run ${i} FAILED ${String(error.message).slice(0, 200)}`);
    } finally {
      await chrome.kill();
    }
  }
}
log(`DONE ${label}`);
