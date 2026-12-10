// QA walkthrough recorder: stubbed backend, axe-core checks at each step, and a video of the run.
// Chrome maps the production hostname to the local HTTPS server, so the real origin, Google button and CSP-free
// build behave as in production. Backend calls are stubbed inside the browser (no real data, no real sign-in).
// Usage: TARGET=<local|production> [NOAXE=1] [NOSHOT=1] node qa-walkthrough.mjs <desktop|mobile> [outDir]
// NOAXE skips the axe pass, which can draw a gray band over the page while the video is recording.
import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const OUT = process.env.UI_OUT ?? decodeURIComponent(new URL("./.out", import.meta.url).pathname);
const [mode, outDir = `${OUT}/qa/${process.env.TARGET ?? "local"}-${mode}`] = process.argv.slice(2);
if (!["desktop", "mobile"].includes(mode)) throw new Error("usage: qa-walkthrough.mjs <desktop|mobile> [outDir]");
mkdirSync(outDir, { recursive: true });

const HOST = "icy-bay-09003b400.8.azurestaticapps.net";
const ORIGIN = `https://${HOST}`;
const isMobile = mode === "mobile";
const VIEW = isMobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };

const NOW = Date.now();
const EXP = Math.floor(NOW / 1000) + 6 * 3600;
const b64u = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const FAKE_TOKEN = `${b64u({ alg: "RS256", typ: "JWT" })}.${b64u({ iss: "accounts.google.com", email: "demo.user@example.com", name: "Demo User", exp: EXP, iat: EXP - 3600 })}.c2lnbmF0dXJl`;
const AUTH_VALUE = JSON.stringify({ token: FAKE_TOKEN, email: "demo.user@example.com", name: "Demo User", exp: EXP });

const CONVS = [
  { id: "conv-direct-0001", type: "direct", title: "Beta-blockers in heart failure", role: "owner", createdAt: NOW - 3 * 864e5, updatedAt: NOW - 864e5, lastPreview: "Which beta-blockers have proven mortality benefit?", memberCount: 1 },
  { id: "conv-direct-0002", type: "direct", title: "Sepsis fluid resuscitation", role: "owner", createdAt: NOW - 5 * 864e5, updatedAt: NOW - 2 * 864e5, lastPreview: "How much crystalloid in the first hour?", memberCount: 1 },
  { id: "conv-group-0003", type: "group", title: "Cardiology journal club", role: "member", createdAt: NOW - 9 * 864e5, updatedAt: NOW - 3 * 864e5, lastPreview: "Check the latest ESC guideline update", memberCount: 4 }
];
const MEMBERS = [
  { userId: "demo", displayName: "Demo User", role: "owner", joinedAt: NOW - 9 * 864e5 },
  { userId: "peer-priya", displayName: "Priya Raman", role: "member", joinedAt: NOW - 8 * 864e5 },
  { userId: "peer-arjun", displayName: "Arjun Mehta", role: "member", joinedAt: NOW - 6 * 864e5 },
  { userId: "peer-li", displayName: "Li Wei", role: "member", joinedAt: NOW - 4 * 864e5 }
];
const LONG_SOURCE = "Harrison\u2019s Principles of Internal Medicine, 21st edition \u2014 Chapter 245: Heart failure and cardiomyopathy";
const MESSAGES = {
  "conv-direct-0001": [
    { id: "m-u1", seq: "000001", role: "user", senderType: "user", senderId: "demo", senderName: "Demo User", text: "Which beta-blockers have proven mortality benefit in heart failure with reduced ejection fraction, and how should they be titrated?", includeWeb: true, sections: [], status: "complete", createdAt: NOW - 3600e3 },
    { id: "m-a1", seq: "000002", role: "assistant", senderType: "assistant", senderId: "medeula", senderName: "medeula", text: "", includeWeb: true, status: "complete", createdAt: NOW - 3500e3, sections: [
      { kind: "web", status: "complete", text: "Recent guidance keeps the same three agents and adds SGLT2 inhibitors alongside them.", sources: [
        { kind: "web", id: "web-1", title: "ESC Guidelines for the diagnosis and treatment of heart failure", url: "https://www.escardio.org/Guidelines" }
      ] },
      { kind: "books", status: "complete", text: "Three beta-blockers have proven mortality benefit in HFrEF: **carvedilol**, **metoprolol succinate**, and **bisoprolol**. Start low and titrate every two weeks as tolerated.\n\n- Check heart rate and blood pressure before each step\n- Do not stop abruptly in ischaemic heart disease", sources: [
        { kind: "books", id: "book-1", title: LONG_SOURCE },
        { kind: "books", id: "book-2", title: "Braunwald\u2019s Heart Disease: A Textbook of Cardiovascular Medicine" }
      ] }
    ] }
  ],
  "conv-group-0003": [
    { id: "m-u2", seq: "000001", role: "user", senderType: "user", senderId: "peer-priya", senderName: "Priya Raman", text: "Has anyone compared the latest ESC update on SGLT2 timing with the book chapter?", includeWeb: false, sections: [], status: "complete", createdAt: NOW - 7200e3 },
    { id: "m-u3", seq: "000002", role: "user", senderType: "user", senderId: "demo", senderName: "Demo User", text: "@medeula summarise what the books say about starting SGLT2 inhibitors early", includeWeb: false, sections: [], status: "complete", createdAt: NOW - 7100e3 },
    { id: "m-a2", seq: "000003", role: "assistant", senderType: "assistant", senderId: "medeula", senderName: "medeula", text: "", includeWeb: false, status: "complete", createdAt: NOW - 7000e3, sections: [
      { kind: "books", status: "complete", text: "The indexed books support starting an SGLT2 inhibitor early in HFrEF, once the patient is stable.", sources: [{ kind: "books", id: "book-3", title: "Current Diagnosis & Treatment: Cardiology" }] }
    ] }
  ]
};

const BOOKS_TEXT = "**First-line treatment** for uncomplicated hypertension in adults is usually a thiazide-type diuretic, an ACE inhibitor or ARB, or a calcium-channel blocker.\n\n- Start one agent and titrate before adding a second\n- Check potassium and kidney function after starting an ACE inhibitor or ARB\n- Confirm the diagnosis with home or ambulatory readings";
const WEB_TEXT = "Major guidelines list the same first-line drug classes. Choice depends on comorbidities such as diabetes, heart failure, or chronic kidney disease.";
// NDJSON events in the shape the app's stream parser expects (see src/lib/contract.ts streamEventSchema).
function streamFor(includeWeb) {
  const chunks = (t) => t.match(/.{1,22}/gs) ?? [t];
  const events = [{ type: "start", section: "books" }];
  if (includeWeb) events.push({ type: "start", section: "web" });
  for (const c of chunks(BOOKS_TEXT)) events.push({ type: "delta", section: "books", text: c });
  events.push({ type: "sources", section: "books", sources: [{ kind: "books", id: "book-9", title: "Harrison\u2019s Principles of Internal Medicine: Hypertension" }] });
  events.push({ type: "section-done", section: "books" });
  if (includeWeb) {
    for (const c of chunks(WEB_TEXT)) events.push({ type: "delta", section: "web", text: c });
    events.push({ type: "sources", section: "web", sources: [{ kind: "web", id: "web-9", title: "ESC/ESH and ACC/AHA hypertension guidance", url: "https://www.escardio.org/Guidelines" }] });
    events.push({ type: "section-done", section: "web" });
  }
  events.push({ type: "done" });
  return events.map((e) => JSON.stringify(e)).join("\n") + "\n";
}

const unmocked = new Set();
const apiCalls = new Set();
const CORS_HEADERS = {
  "access-control-allow-origin": ORIGIN,
  "access-control-allow-headers": "authorization,content-type",
  "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS"
};

async function mock(route, req) {
  const { pathname } = new URL(req.url());
  const method = req.method();
  apiCalls.add(`${method} ${pathname.replace(/conv-[a-z0-9-]+|room-[a-z0-9-]+/g, ":id")}`);
  const json = (body, status = 200) => route.fulfill({ status, headers: { "content-type": "application/json", ...CORS_HEADERS }, body: JSON.stringify(body) });
  if (method === "OPTIONS") return route.fulfill({ status: 204, headers: CORS_HEADERS });
  if (pathname.endsWith("/api/health")) return json({ ok: true, webAvailable: true });
  if (pathname.endsWith("/api/profile")) return method === "GET" ? json({ completed: true, role: "mbbs_student", ageBand: "18_24" }) : json({ ok: true });
  if (pathname.endsWith("/api/conversations") && method === "GET") return json({ available: true, conversations: CONVS });
  const msg = pathname.match(/\/api\/conversations\/([^/]+)\/messages$/);
  if (msg && method === "GET") return json({ messages: MESSAGES[msg[1]] ?? [] });
  if (/\/api\/rooms\/[^/]+\/members$/.test(pathname) && method === "GET") return json({ members: MEMBERS });
  if (pathname.endsWith("/api/chat") || /\/api\/rooms\/[^/]+\/ask$/.test(pathname)) {
    const body = req.postDataJSON?.() ?? {};
    return route.fulfill({ status: 200, headers: { "content-type": "application/x-ndjson", ...CORS_HEADERS }, body: streamFor(body.includeWeb === true) });
  }
  if (pathname.endsWith("/api/track") || pathname.endsWith("/api/feedback")) return route.fulfill({ status: 202, headers: { "content-type": "application/json", ...CORS_HEADERS }, body: "{\"ok\":true}" });
  if (method !== "GET") return json({ ok: true });
  unmocked.add(`${method} ${pathname}`);
  return json({ error: "not mocked in walkthrough" }, 404);
}

// Bug checks run inside the page after each step.
const checkPage = () => {
  const vw = document.documentElement.clientWidth;
  const shown = (el) => { const s = getComputedStyle(el); if (s.display === "none" || s.visibility === "hidden") return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const label = (el) => (el.getAttribute("aria-label") || el.innerText || el.className || el.tagName).toString().replace(/\s+/g, " ").trim().slice(0, 50);
  const all = [...document.body.querySelectorAll("*")].filter(shown);
  const overflowRight = all.filter((el) => el.getBoundingClientRect().right > vw + 0.5 && !el.closest(".sidebar")).slice(0, 5).map((el) => `${label(el)} right=${Math.round(el.getBoundingClientRect().right)}`);
  const smallText = all.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 10).slice(0, 5).map((el) => `${getComputedStyle(el).fontSize} ${label(el)}`);
  const shellEl = document.querySelector(".app-shell");
  const composerEl = document.querySelector(".composer");
  const active = document.activeElement;
  const layout = {
    innerH: window.innerHeight,
    vvH: window.visualViewport ? Math.round(window.visualViewport.height) : null,
    docScrollH: document.documentElement.scrollHeight,
    bodyH: Math.round(document.body.getBoundingClientRect().height),
    shellH: shellEl ? Math.round(shellEl.getBoundingClientRect().height) : null,
    composerBottom: composerEl ? Math.round(composerEl.getBoundingClientRect().bottom) : null,
    scrollY: Math.round(window.scrollY),
    active: active ? `${active.tagName}.${String(active.className).slice(0, 40)}` : null,
  };
  return { docOverflowX: document.documentElement.scrollWidth - vw, overflowRight, smallText, dataSession: document.documentElement.getAttribute("data-session"), layout };
};

const report = { mode, steps: [], axe: [], consoleErrors: [], pageErrors: [], failedRequests: [], unmocked, apiCalls };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// axe-core (WCAG 2.0/2.1/2.2 A+AA plus best practices) on the current view. Read-only; does not change the recording.
async function axeCheck(label) {
  if (process.env.NOAXE) return;
  try {
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
    report.axe.push({ label, violations: result.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: (v.nodes[0]?.target ?? []).join(" ").slice(0, 120) })) });
  } catch (error) {
    report.axe.push({ label, error: String(error.message ?? error).slice(0, 200) });
  }
}
// TARGET=local maps the production hostname to the local build on 3443 (final branch build).
// TARGET=production uses the deployed site as-is (pre-fix baseline).
const TARGET = process.env.TARGET ?? "local";
report.target = TARGET;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: TARGET === "local" ? ["--no-sandbox", `--host-resolver-rules=MAP ${HOST} 127.0.0.1:3443`] : ["--no-sandbox"]
});
const context = await browser.newContext({
  viewport: VIEW,
  deviceScaleFactor: 1,
  isMobile,
  hasTouch: isMobile,
  ignoreHTTPSErrors: true,
  colorScheme: "light",
  recordVideo: { dir: outDir, size: VIEW }
});
// Only backend API calls are stubbed. Everything else (site assets, Google sign-in) goes to the network unchanged.
// The production build calls the Functions app directly (NEXT_PUBLIC_API_BASE_URL), so stub that origin too.
const API_ORIGINS = new Set([ORIGIN, "https://pluto-backend-fnc-app.azurewebsites.net"]);
await context.route("**/api/**", async (route) => {
  const req = route.request();
  const u = new URL(req.url());
  if (u.pathname.startsWith("/api/") && API_ORIGINS.has(u.origin)) return mock(route, req);
  return route.fallback();
});
const page = await context.newPage();
report.consoleWarnings = [];
report.thirdPartyFailed = [];
page.on("console", (m) => {
  if (m.type() === "error") report.consoleErrors.push(m.text().slice(0, 200));
  if (m.type() === "warning") report.consoleWarnings.push(m.text().slice(0, 200));
});
page.on("pageerror", (e) => report.pageErrors.push(String(e.message).slice(0, 200)));
page.on("requestfailed", (r) => {
  const u = new URL(r.url());
  const line = `${r.method()} ${u.origin}${u.pathname} ${r.failure()?.errorText ?? ""}`;
  if (u.origin === ORIGIN) report.failedRequests.push(line);
  else report.thirdPartyFailed.push(line);
});

async function step(name, fn, shot) {
  const started = Date.now();
  try {
    await fn();
  } catch (error) {
    report.steps.push({ name, error: String(error.message ?? error).slice(0, 240) });
    return;
  }
  if (shot && !process.env.NOSHOT) await page.screenshot({ path: `${outDir}/${shot}.png` });
  report.steps.push({ name, ms: Date.now() - started, errorsSoFar: report.consoleErrors.length, warningsSoFar: report.consoleWarnings.length, check: await page.evaluate(checkPage) });
}
const tap = async (sel) => (isMobile ? page.locator(sel).first().tap() : page.locator(sel).first().click());
const pause = (ms) => sleep(ms);

// ---- 1. Signed-out landing ----
await step("Open the site (signed out)", async () => {
  await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
  await page.waitForSelector(".landing-card", { state: "visible" });
  await page.waitForSelector(".google-signin-wrap iframe", { timeout: 15000 }).catch(() => {});
  await pause(2500);
}, `${mode}-1-landing`);

if (isMobile) {
  await step("Scroll to sign-in card", async () => {
    await page.locator(".landing-card").scrollIntoViewIfNeeded();
    await pause(1800);
  }, `${mode}-2-landing-card`);
}

await step("Switch to dark mode", async () => {
  await tap(".theme-toggle");
  await pause(1600);
}, `${mode}-3-landing-dark`);

await step("Back to light mode", async () => {
  await tap(".theme-toggle");
  await pause(1000);
});
// Landing axe runs in a separate page: axe on a page that holds the Google iframe makes Google's style request fail
// (observed only inside this harness), which would pollute the recording page's console.
{
  const landingPage = await context.newPage();
  await landingPage.goto(`${ORIGIN}/`, { waitUntil: "load" });
  await landingPage.waitForSelector(".landing-card", { state: "visible", timeout: 15000 }).catch(() => {});
  await landingPage.waitForTimeout(2000);
  try {
    const result = await new AxeBuilder({ page: landingPage }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
    report.axe.push({ label: "signed-out landing (light)", violations: result.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: (v.nodes[0]?.target ?? []).join(" ").slice(0, 120) })) });
  } catch (error) {
    report.axe.push({ label: "signed-out landing (light)", error: String(error.message ?? error).slice(0, 200) });
  }
  await landingPage.close();
}

// ---- 2. Returning signed-in visitor ----
await step("Restore saved sign-in and reload", async () => {
  await page.evaluate((v) => localStorage.setItem("pluto-google-auth-v1", v), AUTH_VALUE);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector(".topbar", { state: "visible", timeout: 20000 });
  await pause(2000);
}, `${mode}-4-chat-home`);

if (isMobile) {
  await step("Open navigation drawer", async () => {
    await tap(".mobile-menu");
    await page.waitForSelector(".sidebar.open", { state: "visible" });
    await pause(1600);
  }, `${mode}-5-drawer`);
}

await step("Open a saved conversation", async () => {
  await page.getByRole("button", { name: /Beta-blockers in heart failure/ }).first().click();
  await page.waitForSelector(".assistant-answer", { state: "visible", timeout: 15000 });
  await pause(2600);
}, `${mode}-6-saved-answer`);
await axeCheck(`${mode}: signed-in conversation`);

await step("Scroll the answer", async () => {
  await page.mouse.wheel(0, 380);
  await pause(1500);
}, `${mode}-7-answer-scrolled`);

// ---- 3. Ask a new question (stubbed answer) ----
await step("Ask a new question", async () => {
  const box = page.locator(".composer textarea").first();
  const answersBefore = await page.locator(".assistant-answer").count();
  await box.click();
  await box.pressSequentially("What is first-line treatment for hypertension in adults?", { delay: 28 });
  await pause(400);
  await page.locator(".send-button").first().click();
  // Wait for one more answer than before, so this step does not depend on earlier steps.
  await page.waitForFunction((n) => document.querySelectorAll(".assistant-answer").length > n, answersBefore, { timeout: 15000 });
  await pause(2600);
}, `${mode}-8-new-answer`);

// ---- 3b. Study groups are created from a normal chat; the trigger is hidden inside a group room ----
await step("Open study group panel", async () => {
  await tap(".group-trigger-btn");
  await page.waitForSelector(".group-popover", { state: "visible", timeout: 10000 });
  await pause(1800);
}, `${mode}-9-group-panel`);

await step("Close group panel", async () => {
  await page.keyboard.press("Escape");
  await page.mouse.click(10, 10).catch(() => {});
  await pause(900);
});

// ---- 4. Study group room ----
await step("Open study group conversation", async () => {
  if (isMobile) await tap(".mobile-menu").catch(() => {});
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Cardiology journal club/ }).first().click();
  await page.waitForSelector(".topbar-room", { state: "visible", timeout: 15000 });
  await pause(2200);
}, `${mode}-10-group-room`);
await axeCheck(`${mode}: study group room`);

// Inside a group the study group trigger must not render; invite and members live in the ⋯ menu on phones and in text buttons on desktop.
await step("Study group trigger is hidden inside a group", async () => {
  const triggers = await page.locator(".group-trigger-btn").count();
  if (triggers !== 0) throw new Error(`study group trigger is still rendered inside a group (${triggers})`);
  if (isMobile) {
    await tap(".room-menu-btn");
    await page.waitForSelector(".room-menu-panel:not([hidden])", { state: "visible", timeout: 10000 });
  } else {
    await page.locator(".room-action-desktop").first().waitFor({ state: "visible", timeout: 10000 });
  }
  await pause(1600);
}, `${mode}-11-group-actions`);
await axeCheck(`${mode}: group actions`);

if (isMobile) {
  await step("Escape closes the group actions and returns focus", async () => {
    await page.keyboard.press("Escape");
    await page.waitForSelector(".room-menu-panel", { state: "hidden", timeout: 5000 });
    const focusedButton = await page.evaluate(() => document.activeElement?.classList.contains("room-menu-btn") ?? false);
    if (!focusedButton) throw new Error("focus did not return to the group actions button");
    await pause(600);
  });
  await step("Tap outside closes the group actions", async () => {
    await tap(".room-menu-btn");
    await page.waitForSelector(".room-menu-panel:not([hidden])", { state: "visible", timeout: 5000 });
    await pause(400);
    await page.touchscreen.tap(195, 430);
    await page.waitForSelector(".room-menu-panel", { state: "hidden", timeout: 5000 });
    await pause(600);
  });
}

await step("Open members from the group actions", async () => {
  if (isMobile) {
    await tap(".room-menu-btn");
    await page.waitForSelector(".room-menu-panel:not([hidden])", { state: "visible", timeout: 10000 });
    await tap(".room-menu-panel .room-menu-item >> nth=1");
  } else await tap(".room-action-desktop >> nth=1");
  await page.waitForSelector(".room-members-bar", { state: "visible", timeout: 10000 });
  await pause(1600);
}, `${mode}-12-group-members`);

await step("Dark mode in chat", async () => {
  await tap(".topbar .theme-toggle, .topbar-actions .theme-toggle");
  await pause(2000);
}, `${mode}-11-chat-dark`);
await axeCheck(`${mode}: chat dark mode`);

await pause(800);
report.finalPageState = await page.evaluate(() => ({ url: location.pathname, h1: document.querySelector("h1")?.textContent ?? null, topbar: Boolean(document.querySelector(".topbar")) }));

const videoPath = await page.video().path();
await context.close();
await browser.close();
report.unmocked = [...unmocked];
report.apiCalls = [...apiCalls];
report.videoPath = videoPath;
writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 2));
console.log(`${mode}: steps=${report.steps.length} errors=${report.steps.filter((s) => s.error).length} consoleErrors=${report.consoleErrors.length} pageErrors=${report.pageErrors.length} failedRequests=${report.failedRequests.length} unmocked=${report.unmocked.length}`);
console.log(`video: ${videoPath}`);
