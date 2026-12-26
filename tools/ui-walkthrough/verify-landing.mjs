// Usage: node verify-landing.mjs <baseUrl> <outDir>
// Checks the landing-first change in a real Chrome: static HTML, signed-out flow, and signed-in pre-hydration hint.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const OUT = process.env.UI_OUT ?? decodeURIComponent(new URL("./.out", import.meta.url).pathname);
const [base, outDir = `${OUT}/verify`] = process.argv.slice(2);
if (!base) throw new Error("usage: verify-landing.mjs <baseUrl> [outDir]");
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--no-sandbox"]
});
const report = {};
const KNOWN_LOCAL = /GSI_LOGGER|gsi\/style|gsi\/button|Failed to load resource|403|ERR_FAILED|blocked by CORS/;

async function visibleText(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && el.getBoundingClientRect().height > 0 ? el.textContent.trim().slice(0, 60) : "(hidden)";
  }, selector);
}

// 1) JavaScript disabled: the prerendered HTML alone must show the landing heading.
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: "load" });
  report.noJs = { h1: await visibleText(page, "h1"), signInSlotChildren: await page.evaluate(() => document.querySelector(".landing-signin-slot")?.children.length ?? -1) };
  await page.screenshot({ path: `${outDir}/nojs-mobile.png` });
  await ctx.close();
}

// 2) Signed-out with JavaScript: landing visible, sign-in slot reserved, page errors only from the local origin.
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  const pageErrors = [];
  page.on("console", (m) => { if (m.type() === "error" && !KNOWN_LOCAL.test(m.text())) errors.push(m.text().slice(0, 200)); });
  page.on("pageerror", (e) => pageErrors.push(String(e.message).slice(0, 200)));
  await page.goto(base, { waitUntil: "load" });
  await page.waitForTimeout(2500);
  report.signedOut = {
    h1: await visibleText(page, "h1"),
    dataSession: await page.evaluate(() => document.documentElement.getAttribute("data-session")),
    sessionSlotHeight: await page.evaluate(() => Math.round(document.querySelector(".landing-signin-slot")?.getBoundingClientRect().height ?? -1)),
    unexpectedConsoleErrors: errors,
    pageErrors
  };
  await page.screenshot({ path: `${outDir}/signed-out-desktop.png` });
  await ctx.close();
}

// 3) Signed-in (seeded session): before the app chunks run, only the brand shows; landing is hidden; hint is cleared after restore.
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  // Unsigned JWT-shaped token: the client only decodes the payload (email, exp, name).
  const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const token = `${b64url({ alg: "none" })}.${b64url({ email: "demo@example.com", name: "Demo", exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
  await ctx.addInitScript((t) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("pluto-google-auth-v1", JSON.stringify({ token: t, email: "demo@example.com", name: "Demo", exp: Math.floor(Date.now() / 1000) + 3600 }));
      sessionStorage.setItem("seeded", "1");
    }
  }, token);
  const page = await ctx.newPage();
  // Hold the app bundles so we can observe the state before hydration.
  const releaseAt = Date.now() + 2500;
  await page.route(/\/_next\/static\/chunks\/[^?]*\.js(\?.*)?$/, async (route) => {
    await new Promise((r) => setTimeout(r, Math.max(0, releaseAt - Date.now())));
    await route.continue().catch(() => {});
  });
  await page.goto(base, { waitUntil: "commit" });
  await page.waitForTimeout(400);
  report.signedInPreHydration = {
    dataSession: await page.evaluate(() => document.documentElement.getAttribute("data-session")),
    h1: await visibleText(page, "h1"),
    footer: await visibleText(page, ".landing-footer"),
    brand: await visibleText(page, ".brand")
  };
  await page.screenshot({ path: `${outDir}/signed-in-pre-hydration-mobile.png` });
  await page.waitForTimeout(5000);
  report.signedInAfterRestore = {
    dataSession: await page.evaluate(() => document.documentElement.getAttribute("data-session")),
    landingStillVisible: await visibleText(page, ".landing-main")
  };
  await page.screenshot({ path: `${outDir}/signed-in-after-restore-mobile.png` });
  await ctx.close();
}

await browser.close();
console.log(JSON.stringify(report, null, 2));
