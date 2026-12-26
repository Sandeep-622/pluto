// Usage: node axe-scan.mjs <label> <url> <outDir>
// Runs axe-core (WCAG 2.0/2.1/2.2 A+AA + best practices) on the landing page at desktop and phone sizes.
import { chromium, devices } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const OUT = process.env.UI_OUT ?? decodeURIComponent(new URL("./.out", import.meta.url).pathname);
const [label, url, outDir = `${OUT}/axe`] = process.argv.slice(2);
if (!label || !url) throw new Error("usage: axe-scan.mjs <label> <url> [outDir]");
mkdirSync(outDir, { recursive: true });

const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });

const profiles = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { ...devices["iPhone 14"], userAgent: undefined }
};

const summary = { label, url, runs: {} };
for (const [name, profile] of Object.entries(profiles)) {
  const context = await browser.newContext({ ...profile, colorScheme: "light" });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  page.on("console", (msg) => { if (msg.type() === "error" || msg.type() === "warning") consoleErrors.push(`${msg.type()}: ${msg.text().slice(0, 240)}`); });
  page.on("pageerror", (err) => pageErrors.push(String(err.message).slice(0, 240)));
  page.on("requestfailed", (req) => failedRequests.push(`${req.method()} ${req.url().slice(0, 160)} ${req.failure()?.errorText ?? ""}`));
  await page.goto(url, { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(3000);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  const pick = (list) => list.map((v) => ({
    id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length,
    sample: v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")
  }));
  summary.runs[name] = {
    violations: pick(results.violations),
    incomplete: results.incomplete.length,
    passes: results.passes.length,
    consoleErrors, pageErrors, failedRequests
  };
  await context.close();
}
await browser.close();
writeFileSync(`${outDir}/${label}.json`, JSON.stringify(summary, null, 2));
for (const [name, run] of Object.entries(summary.runs)) {
  const counts = run.violations.reduce((acc, v) => { acc[v.impact] = (acc[v.impact] ?? 0) + 1; return acc; }, {});
  console.log(`${label} ${name}: violations=${run.violations.length} ${JSON.stringify(counts)} consoleErrors=${run.consoleErrors.length} pageErrors=${run.pageErrors.length} failedRequests=${run.failedRequests.length} passes=${run.passes}`);
}
