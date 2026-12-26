// Screenshots of the landing header and the chat topbar at chosen widths, plus horizontal overflow at each width.
// Catches wrapping and overflow that the desktop and mobile QA walkthroughs do not check.
// Usage: TARGET=<local|production> node header-widths.mjs [outDir] <width...>
// The chat view uses a demo sign-in in localStorage, so the topbar renders without Google.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const OUT = process.env.UI_OUT ?? decodeURIComponent(new URL("./.out", import.meta.url).pathname);
const [outDir = `${OUT}/widths`, ...widths] = process.argv.slice(2);
if (!widths.length) throw new Error("usage: header-widths.mjs [outDir] <width...>");
const HOST = "icy-bay-09003b400.8.azurestaticapps.net";
const TARGET = process.env.TARGET ?? "local";
const BASE = TARGET === "local" ? `https://${HOST}:3443` : `https://${HOST}`;
mkdirSync(outDir, { recursive: true });
const EXP = Math.floor(Date.now() / 1000) + 6 * 3600;
const b64u = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const FAKE_TOKEN = `${b64u({ alg: "RS256", typ: "JWT" })}.${b64u({ iss: "accounts.google.com", email: "demo.user@example.com", name: "Demo User", exp: EXP, iat: EXP - 3600 })}.c2lnbmF0dXJl`;
const AUTH_VALUE = JSON.stringify({ token: FAKE_TOKEN, email: "demo.user@example.com", name: "Demo User", exp: EXP });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: TARGET === "local" ? ["--no-sandbox", `--host-resolver-rules=MAP ${HOST} 127.0.0.1:3443`] : ["--no-sandbox"],
});
for (const w of widths.map(Number)) {
  const context = await browser.newContext({
    viewport: { width: w, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.waitForSelector(".landing-header", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
  const landingOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.screenshot({ path: `${outDir}/${TARGET}-${w}-landing.png`, clip: { x: 0, y: 0, width: w, height: 140 } });
  await page.evaluate((v) => localStorage.setItem("pluto-google-auth-v1", v), AUTH_VALUE);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector(".topbar", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
  const chatOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.screenshot({ path: `${outDir}/${TARGET}-${w}-chat.png`, clip: { x: 0, y: 0, width: w, height: 110 } });
  console.log(`${TARGET} ${w}px: landing overflow=${landingOverflow}px chat overflow=${chatOverflow}px`);
  await context.close();
}
await browser.close();
