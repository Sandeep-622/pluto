// Feature tour recorder for the PR #41 before/after videos.
// TARGET=production records the deployed site (before). TARGET=local records this branch's build (after),
// served on the production hostname by serve-swa.mjs on port 3443.
// Backend calls are stubbed inside the browser. Google sign-in cannot be automated, so a demo identity is restored.
// Steps that a build does not have are skipped and listed in report.json.
// Usage: TARGET=<production|local> node feature-tour.mjs <desktop|mobile> <outDir>
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";

const OUT = process.env.UI_OUT ?? decodeURIComponent(new URL("./.out", import.meta.url).pathname);
const [mode = "desktop", outDir = `${OUT}/tour/${process.env.TARGET ?? "production"}-${mode}`] = process.argv.slice(2);
if (!["desktop", "mobile"].includes(mode)) throw new Error("usage: feature-tour.mjs <desktop|mobile> [outDir]");
const TARGET = process.env.TARGET ?? "production";
if (!["production", "local"].includes(TARGET)) throw new Error("TARGET must be production or local");
mkdirSync(outDir, { recursive: true });

const HOST = "icy-bay-09003b400.8.azurestaticapps.net";
const ORIGIN = `https://${HOST}`;
const BACKEND = "https://pluto-backend-fnc-app.azurewebsites.net";
const isMobile = mode === "mobile";
const VIEW = isMobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Demo identity. The token is unsigned; the page only decodes it for the name and email.
const NOW = Date.now();
const EXP = Math.floor(NOW / 1000) + 6 * 3600;
const b64u = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const FAKE_TOKEN = `${b64u({ alg: "RS256", typ: "JWT" })}.${b64u({ iss: "accounts.google.com", email: "demo.user@example.com", name: "Demo User", exp: EXP, iat: EXP - 3600 })}.c2lnbmF0dXJl`;
const AUTH_VALUE = JSON.stringify({ token: FAKE_TOKEN, email: "demo.user@example.com", name: "Demo User", exp: EXP });

// Stub data (same content as the walkthrough recorder).
const SEED_CONVS = [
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
const SEED_MESSAGES = {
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

// NDJSON events in the shape the app's stream parser expects.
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

// Stateful stub: groups created, left, or messaged during the tour behave like the real API.
const state = { profileCompleted: false, conversations: structuredClone(SEED_CONVS), messages: structuredClone(SEED_MESSAGES), members: {} };
const CORS = { "access-control-allow-origin": ORIGIN, "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" };
const report = { target: TARGET, mode, steps: [], skipped: [], failed: [], consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], unmocked: new Set(), apiCalls: new Set() };

async function mock(route, req) {
  const url = new URL(req.url());
  const { pathname } = url;
  const method = req.method();
  report.apiCalls.add(`${method} ${pathname.replace(/conv-[a-z0-9-]+|room-[a-z0-9-]+/g, ":id")}`);
  const json = (body, status = 200) => route.fulfill({ status, headers: { "content-type": "application/json", ...CORS }, body: JSON.stringify(body) });
  if (method === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
  if (pathname.endsWith("/api/health")) return json({ ok: true, webAvailable: true });
  if (pathname.endsWith("/api/profile")) {
    if (method === "GET") return json(state.profileCompleted ? { completed: true, role: "mbbs_student", ageBand: "18_24" } : { completed: false });
    const body = req.postDataJSON?.() ?? {};
    state.profileCompleted = true;
    return json({ ok: true, completed: true, role: body.role, ageBand: body.ageBand });
  }
  if (pathname.endsWith("/api/conversations") && method === "GET") return json({ available: true, conversations: state.conversations });
  const convMessages = pathname.match(/\/api\/conversations\/([^/]+)\/messages$/);
  if (convMessages && method === "GET") return json({ messages: state.messages[convMessages[1]] ?? [] });
  const convItem = pathname.match(/\/api\/conversations\/([^/]+)$/);
  if (convItem && method === "DELETE") {
    state.conversations = state.conversations.filter((c) => c.id !== convItem[1]);
    return json({ ok: true });
  }
  if (pathname.endsWith("/api/rooms") && method === "POST") {
    const body = req.postDataJSON?.() ?? {};
    const id = `conv-group-${Date.now().toString(36)}`;
    const conversation = { id, type: "group", title: String(body.title || "Study group").slice(0, 100), role: "owner", createdAt: Date.now(), updatedAt: Date.now(), lastPreview: "", memberCount: 1 };
    state.conversations = [conversation, ...state.conversations];
    state.members[id] = [{ userId: "demo", displayName: "Demo User", role: "owner", joinedAt: Date.now() }];
    state.messages[id] = [];
    return json({ conversation });
  }
  if (/\/api\/rooms\/[^/]+\/invites$/.test(pathname) && method === "POST") return json({ code: "TOUR-7K2Q", expiresAt: Date.now() + 7 * 864e5 });
  const roomMembers = pathname.match(/\/api\/rooms\/([^/]+)\/members$/);
  if (roomMembers && method === "GET") return json({ members: state.members[roomMembers[1]] ?? MEMBERS });
  const leave = pathname.match(/\/api\/rooms\/([^/]+)\/members\/me$/);
  if (leave && method === "DELETE") {
    state.conversations = state.conversations.filter((c) => c.id !== leave[1]);
    return json({ ok: true });
  }
  const roomMessage = pathname.match(/\/api\/rooms\/([^/]+)\/messages$/);
  if (roomMessage && method === "POST") {
    const body = req.postDataJSON?.() ?? {};
    const message = { id: `m-${Date.now().toString(36)}`, seq: String(Date.now()).slice(-6).padStart(6, "0"), role: "user", senderType: "user", senderId: "demo", senderName: "Demo User", text: body.text ?? "", includeWeb: body.includeWeb === true, sections: [], status: "complete", createdAt: Date.now() };
    state.messages[roomMessage[1]] = [...(state.messages[roomMessage[1]] ?? []), message];
    return json({ message, shouldInvokeBot: false });
  }
  if (pathname.endsWith("/api/chat") || /\/api\/rooms\/[^/]+\/ask$/.test(pathname)) {
    const body = req.postDataJSON?.() ?? {};
    await sleep(900);
    return route.fulfill({ status: 200, headers: { "content-type": "application/x-ndjson", ...CORS }, body: streamFor(body.includeWeb === true) });
  }
  if (pathname.endsWith("/api/track") || pathname.endsWith("/api/feedback")) return route.fulfill({ status: 202, headers: { "content-type": "application/json", ...CORS }, body: "{\"ok\":true}" });
  if (method !== "GET") return json({ ok: true });
  report.unmocked.add(`${method} ${pathname}`);
  return json({ error: "not mocked in tour" }, 404);
}

// Visible cursor for the recording (Playwright does not draw one). Top frame only; pointer-events are off.
const CURSOR_INIT = () => {
  if (window.top !== window) return;
  const install = () => {
    if (document.getElementById("tour-cursor")) return;
    const style = document.createElement("style");
    style.textContent = "#tour-cursor{position:fixed;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:#111;border:2px solid #fff;pointer-events:none;z-index:2147483647;transform:translate(-200px,-200px)}.tour-ripple{position:fixed;left:0;top:0;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;border:2px solid #111;pointer-events:none;z-index:2147483646}";
    document.documentElement.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "tour-cursor";
    document.documentElement.appendChild(cursor);
    window.addEventListener("pointermove", (e) => { cursor.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; }, { capture: true, passive: true });
    window.addEventListener("pointerdown", (e) => {
      cursor.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      const ripple = document.createElement("div");
      ripple.className = "tour-ripple";
      document.documentElement.appendChild(ripple);
      ripple.animate(
        [{ opacity: 0.85, transform: `translate(${e.clientX}px, ${e.clientY}px) scale(0.4)` }, { opacity: 0, transform: `translate(${e.clientX}px, ${e.clientY}px) scale(1.8)` }],
        { duration: 480, easing: "ease-out" }
      ).onfinish = () => ripple.remove();
    }, { capture: true, passive: true });
  };
  if (document.documentElement) install();
  else document.addEventListener("DOMContentLoaded", install, { once: true });
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--no-sandbox", ...(TARGET === "local" ? [`--host-resolver-rules=MAP ${HOST} 127.0.0.1:3443`] : [])]
});
const context = await browser.newContext({
  viewport: VIEW,
  deviceScaleFactor: 1,
  isMobile,
  hasTouch: isMobile,
  colorScheme: "light",
  ignoreHTTPSErrors: true,
  recordVideo: { dir: outDir, size: VIEW }
});
await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN });
await context.addInitScript(CURSOR_INIT);
await context.route("**/api/**", async (route) => {
  const req = route.request();
  const u = new URL(req.url());
  if (u.pathname.startsWith("/api/") && (u.origin === ORIGIN || u.origin === BACKEND)) return mock(route, req);
  return route.fallback();
});
const page = await context.newPage();
page.on("dialog", (dialog) => dialog.accept());
page.on("console", (m) => {
  if (m.type() === "error") report.consoleErrors.push(m.text().slice(0, 220));
  if (m.type() === "warning") report.consoleWarnings.push(m.text().slice(0, 220));
});
page.on("pageerror", (e) => report.pageErrors.push(String(e.message).slice(0, 220)));
page.on("requestfailed", (r) => {
  const u = new URL(r.url());
  if (u.origin === ORIGIN) report.failedRequests.push(`${r.method()} ${u.pathname} ${r.failure()?.errorText ?? ""}`);
});

const t0 = Date.now();
const pause = (ms) => sleep(ms);
const press = async (locator) => {
  await locator.first().scrollIntoViewIfNeeded().catch(() => {});
  if (isMobile) await locator.first().tap();
  else await locator.first().click();
};
// On phones the sidebar is a drawer. Open it only when it is closed.
const openSidebar = async () => {
  if (!isMobile || (await page.locator(".sidebar.open").count()) > 0) return;
  await press(page.locator(".mobile-menu"));
  await page.waitForSelector(".sidebar.open", { state: "visible", timeout: 8000 });
  await pause(1200);
};

// Thrown from inside a scene when the build lacks the feature. The scene is then recorded as skipped, not failed.
class SkipScene extends Error {}

// Runs one scene. Skips it (and records why) when the build lacks the feature or the scene does not apply to this device.
async function scene(name, fn, { needs = null, when = true } = {}) {
  const at = Date.now() - t0;
  if (!when) return report.skipped.push({ name, reason: isMobile ? "desktop only" : "phone only" });
  if (needs && (await page.locator(needs).count()) === 0) return report.skipped.push({ name, reason: `not in this build (${needs})` });
  try {
    await fn();
    report.steps.push({ name, at, ok: true });
  } catch (error) {
    if (error instanceof SkipScene) return report.skipped.push({ name, reason: error.message });
    report.steps.push({ name, at, ok: false, error: String(error.message ?? error).slice(0, 260) });
  }
}

// ---- Signed-out landing ----
await scene("Signed-out landing", async () => {
  await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
  await page.waitForSelector(".landing-card", { state: "visible", timeout: 20000 });
  await page.waitForSelector(".google-signin-wrap iframe", { timeout: 15000 }).catch(() => {});
  await pause(2800);
  if (isMobile) {
    await page.locator(".landing-card").scrollIntoViewIfNeeded();
    await pause(1800);
    await page.evaluate(() => window.scrollTo(0, 0));
    await pause(700);
  }
});

// Without a landing page there is nothing to record, so stop here instead of writing a report of skips.
if (!report.steps.at(-1)?.ok) {
  console.error("Landing page did not load. Is the site (or the local emulator on port 3443) running?");
  await finish(2);
  process.exit(2);
}

await scene("Dark mode on the landing", async () => {
  await press(page.locator(".theme-toggle"));
  await pause(1700);
  await press(page.locator(".theme-toggle"));
  await pause(1000);
}, { needs: ".theme-toggle" });

// ---- Sign in with the demo identity ----
await scene("Sign in with a demo identity", async () => {
  await page.evaluate((v) => localStorage.setItem("pluto-google-auth-v1", v), AUTH_VALUE);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector(".topbar, .onboarding-card", { state: "visible", timeout: 20000 });
  await pause(1600);
});

await scene("First-time profile: role and age range", async () => {
  await press(page.locator(".role-card"));
  await pause(900);
  const ages = await page.locator("#age-band option").evaluateAll((options) => options.map((o) => o.value).filter(Boolean));
  await page.selectOption("#age-band", ages[Math.min(1, ages.length - 1)]);
  await pause(800);
  await press(page.locator(".onboarding-submit"));
  await page.waitForSelector(".topbar", { state: "visible", timeout: 20000 });
  await pause(1500);
}, { needs: ".onboarding-card" });

// ---- Chat ----
await scene("Start from a suggested question", async () => {
  await page.waitForSelector(".topbar", { state: "visible", timeout: 20000 });
  await pause(1800);
  // Suggestions show on a blank chat. Builds that reopen the latest saved chat need "New conversation" first.
  if ((await page.locator(".suggestions button").count()) === 0 && (await page.locator(".new-chat").count()) > 0) {
    await openSidebar();
    await press(page.locator(".new-chat"));
    await pause(1200);
  }
  if ((await page.locator(".suggestions button").count()) === 0) throw new SkipScene("not in this build (.suggestions button)");
  const suggestion = page.locator(".suggestions button").first();
  await suggestion.hover().catch(() => {});
  await pause(700);
  await press(suggestion);
  await pause(700);
  await press(page.locator(".send-button"));
  await page.waitForSelector(".assistant-answer", { state: "visible", timeout: 20000 });
  await pause(2400);
});

await scene("Ask a question and read the answer", async () => {
  const box = page.locator(".composer textarea").first();
  await box.click();
  await box.fill("");
  await box.pressSequentially("What is first-line treatment for hypertension in adults?", { delay: 26 });
  await pause(500);
  const before = await page.locator(".assistant-answer").count();
  await press(page.locator(".send-button"));
  await page.waitForFunction((n) => document.querySelectorAll(".assistant-answer").length > n, before, { timeout: 20000 });
  await pause(2800);
});

await scene("Mark the answer helpful", async () => {
  await press(page.locator(".feedback-btn"));
  await page.waitForSelector(".feedback-thanks", { state: "visible", timeout: 8000 }).catch(() => {});
  await pause(1500);
}, { needs: ".feedback-btn" });

await scene("Scroll through the answer", async () => {
  await page.mouse.move(VIEW.width / 2, VIEW.height / 2);
  await page.mouse.wheel(0, 360);
  await pause(1400);
  await page.mouse.wheel(0, -360);
  await pause(800);
});

await scene("Reopen a previous conversation", async () => {
  await openSidebar();
  // Production keeps history in this browser and has no seeded chats. Start a fresh chat when no earlier one exists.
  if ((await page.locator(".history-item:not(.active) > button").count()) === 0) {
    await press(page.locator(".new-chat"));
    await pause(1400);
    await openSidebar();
  }
  const named = page.getByRole("button", { name: /Beta-blockers in heart failure/ });
  const target = (await named.count()) > 0 ? named.first() : page.locator(".history-item:not(.active) > button").first();
  await press(target);
  await page.waitForSelector(".assistant-answer", { state: "visible", timeout: 15000 });
  await pause(2600);
}, { needs: ".history-item" });

await scene("Dark mode in chat", async () => {
  await press(page.locator(".topbar .theme-toggle"));
  await pause(2000);
  await press(page.locator(".topbar .theme-toggle"));
  await pause(900);
}, { needs: ".topbar .theme-toggle" });

await scene("Collapse and expand the sidebar", async () => {
  await press(page.locator(".sidebar-toggle"));
  await page.waitForSelector(".sidebar.collapsed", { state: "attached", timeout: 5000 });
  await pause(2000);
  await press(page.locator(".sidebar-toggle"));
  await page.waitForSelector(".sidebar:not(.collapsed)", { state: "attached", timeout: 5000 });
  await pause(1200);
}, { needs: ".sidebar-toggle", when: !isMobile });

// ---- Study groups (this branch) ----
await scene("Start a study group from a chat", async () => {
  await press(page.locator(".group-trigger-btn"));
  await page.waitForSelector(".group-popover", { state: "visible", timeout: 10000 });
  await pause(1200);
  const input = page.locator(".group-form input").first();
  await press(input);
  await input.pressSequentially("Renal pharmacology journal club", { delay: 24 });
  await pause(600);
  await press(page.locator(".group-form button[type=submit]"));
  await page.waitForSelector(".topbar-room", { state: "visible", timeout: 15000 });
  await pause(1800);
}, { needs: ".group-trigger-btn" });

await scene("Group room: invite link and members", async () => {
  if (isMobile) {
    await press(page.locator(".room-menu-btn"));
    await page.waitForSelector(".room-menu-panel:not([hidden])", { state: "visible", timeout: 8000 });
    await pause(1500);
    await press(page.locator(".room-menu-panel .room-menu-item").first());
    await pause(900);
    await press(page.locator(".room-menu-btn"));
    await page.waitForSelector(".room-menu-panel:not([hidden])", { state: "visible", timeout: 8000 });
    await press(page.locator(".room-menu-panel .room-menu-item").nth(1));
  } else {
    await press(page.locator(".room-action-desktop").first());
    await page.waitForFunction(() => [...document.querySelectorAll(".room-action-desktop")].some((b) => b.textContent.includes("Link copied")), null, { timeout: 8000 });
    await pause(1400);
    await press(page.locator(".room-action-desktop").nth(1));
  }
  await page.waitForSelector(".room-members-bar", { state: "visible", timeout: 10000 });
  await pause(2000);
}, { needs: ".topbar-room" });

await scene("Post a message to the group", async () => {
  const box = page.locator(".composer textarea").first();
  await box.click();
  await box.fill("");
  await box.pressSequentially("Has anyone compared the latest SGLT2 timing with the book chapter?", { delay: 22 });
  await pause(500);
  await press(page.locator(".send-button"));
  await page.waitForSelector("text=Has anyone compared the latest SGLT2", { state: "visible", timeout: 10000 });
  await pause(2000);
}, { needs: ".topbar-room" });

await scene("Leave the study group", async () => {
  if (!(await page.locator(".room-members-bar").isVisible().catch(() => false))) {
    if (isMobile) {
      await press(page.locator(".room-menu-btn"));
      await page.waitForSelector(".room-menu-panel:not([hidden])", { state: "visible", timeout: 8000 });
      await press(page.locator(".room-menu-panel .room-menu-item").nth(1));
    } else {
      await press(page.locator(".room-action-desktop").nth(1));
    }
    await page.waitForSelector(".room-members-bar", { state: "visible", timeout: 8000 });
  }
  await pause(1200);
  await press(page.locator(".room-leave-btn"));
  await page.waitForSelector(".topbar-room", { state: "detached", timeout: 10000 }).catch(() => {});
  await pause(1800);
}, { needs: ".topbar-room" });

await scene("Open an existing study group", async () => {
  await openSidebar();
  await press(page.getByRole("button", { name: /Cardiology journal club/ }));
  await page.waitForSelector(".topbar-room", { state: "visible", timeout: 15000 });
  await pause(2200);
}, { needs: "nav[aria-label='Study groups'] button" });

await scene("Group actions menu on phones", async () => {
  await press(page.locator(".room-menu-btn"));
  await page.waitForSelector(".room-menu-panel:not([hidden])", { state: "visible", timeout: 8000 });
  await pause(1800);
  await page.keyboard.press("Escape");
  await page.waitForSelector(".room-menu-panel", { state: "hidden", timeout: 5000 });
  await pause(900);
  await press(page.locator(".room-menu-btn"));
  await page.waitForSelector(".room-menu-panel:not([hidden])", { state: "visible", timeout: 8000 });
  await pause(700);
  await page.touchscreen.tap(195, 430);
  await page.waitForSelector(".room-menu-panel", { state: "hidden", timeout: 5000 });
  await pause(900);
}, { needs: ".room-menu-btn", when: isMobile });

// ---- Sign out ----
await scene("Sign out", async () => {
  await openSidebar();
  await press(page.locator(".sign-out"));
  await page.waitForSelector(".landing-card", { state: "visible", timeout: 15000 });
  await pause(2600);
}, { needs: ".sign-out" });

// Writes report.json, closes the browser (which finalizes the video), and sets the exit code (1 when any scene failed).
async function finish(exitCode) {
  await pause(600);
  const videoPath = await page.video().path();
  await context.close();
  await browser.close();
  const out = { ...report, unmocked: [...report.unmocked], apiCalls: [...report.apiCalls], videoPath, durationMs: Date.now() - t0 };
  writeFileSync(`${outDir}/report.json`, JSON.stringify(out, null, 2));
  const okCount = report.steps.filter((s) => s.ok).length;
  console.log(`${TARGET} ${mode}: ok=${okCount} failed=${report.steps.length - okCount} skipped=${report.skipped.length} consoleErrors=${report.consoleErrors.length} pageErrors=${report.pageErrors.length} failedRequests=${report.failedRequests.length}`);
  console.log(`video: ${videoPath}`);
  process.exitCode = exitCode;
}
await finish(report.steps.some((s) => !s.ok) ? 1 : 0);
