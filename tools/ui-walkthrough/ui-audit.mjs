// UI audit harness: read-only. Mocks every /api/ call, blocks other third-party hosts, never fixes anything.
// Run it through run.sh: run.sh ui-audit   (env: TARGET=live,local  STATES=<name,...>  OUT_FILE=<path>)
// Phones render in WebKit (run.sh setup installs it); desktop renders in system Chrome.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, webkit, devices } from 'playwright-core';

const OUT = process.env.UI_OUT ?? decodeURIComponent(new URL('./.out', import.meta.url).pathname);
const APP_DIR = process.env.APP_DIR ?? decodeURIComponent(new URL('../..', import.meta.url).pathname).replace(/\/$/, '');

const SHOTS = process.env.SHOTS_DIR ?? `${OUT}/ui-audit/shots`;
const LIVE_URL = 'https://icy-bay-09003b400.8.azurestaticapps.net/';
const LOCAL_DIR = process.env.LOCAL_DIR ?? `${APP_DIR}/out`;
const LOCAL_PORT = 3401;
const LOCAL_URL = `http://127.0.0.1:${LOCAL_PORT}/`;
const TARGETS = (process.env.TARGET ?? 'live,local').split(',');
const OUT_FILE = process.env.OUT_FILE ?? `${OUT}/ui-audit/results.json`;
const ONLY_STATES = process.env.STATES ? process.env.STATES.split(',') : null;
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });

// ---------- static server for the local main build (SWA-style navigation fallback) ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff'
};
function startStaticServer(root, port) {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let file = path.join(root, pathname);
    if (pathname.endsWith('/')) file = path.join(file, 'index.html');
    let status = 200;
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (pathname.startsWith('/_next/') || path.extname(pathname)) { status = 404; file = path.join(root, '404.html'); }
      else file = path.join(root, 'index.html');
    }
    res.writeHead(status, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

// ---------- mocked backend (never reaches the real API) ----------
const NOW = Date.now();
const EXP = Math.floor(NOW / 1000) + 6 * 3600;
const b64u = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const FAKE_TOKEN = `${b64u({ alg: 'RS256', typ: 'JWT' })}.${b64u({ iss: 'accounts.google.com', email: 'audit.user@example.com', name: 'Audit User', exp: EXP, iat: EXP - 3600 })}.c2lnbmF0dXJl`;
const AUTH_VALUE = JSON.stringify({ token: FAKE_TOKEN, email: 'audit.user@example.com', name: 'Audit User', exp: EXP });
const CONVS = [
  { id: 'conv-direct-0001', type: 'direct', title: 'Beta-blockers in heart failure', role: 'owner', createdAt: NOW - 3 * 864e5, updatedAt: NOW - 864e5, lastPreview: 'Which beta-blockers have proven mortality benefit?', memberCount: 1 },
  { id: 'conv-direct-0002', type: 'direct', title: 'Sepsis fluid resuscitation', role: 'owner', createdAt: NOW - 5 * 864e5, updatedAt: NOW - 2 * 864e5, lastPreview: 'How much crystalloid in the first hour?', memberCount: 1 },
  { id: 'conv-group-0003', type: 'group', title: 'Cardiology journal club', role: 'member', createdAt: NOW - 9 * 864e5, updatedAt: NOW - 3 * 864e5, lastPreview: 'Check the latest ESC guideline update', memberCount: 4 }
];
const LONG_SOURCE = 'Harrison\u2019s Principles of Internal Medicine, 21st edition \u2014 Chapter 245: Heart failure and cardiomyopathy, with a deliberately long title to test wrapping';
const MESSAGES = {
  'conv-direct-0001': [
    { id: 'msg-user-0001', seq: '000001', role: 'user', senderType: 'user', senderId: 'audit-user', senderName: 'Audit User', text: 'Which beta-blockers have proven mortality benefit in heart failure with reduced ejection fraction, and how should they be titrated?', includeWeb: true, sections: [], status: 'complete', createdAt: NOW - 3600e3 },
    { id: 'msg-asst-0001', seq: '000002', role: 'assistant', senderType: 'assistant', senderId: 'medeula', senderName: 'medeula', text: '', includeWeb: true, status: 'complete', createdAt: NOW - 3500e3, sections: [
      { kind: 'books', status: 'complete', text: 'Three beta-blockers have proven mortality benefit in HFrEF: **carvedilol**, **metoprolol succinate**, and **bisoprolol**. Start low and titrate every two weeks as tolerated.\n\n- Check heart rate and blood pressure before each step\n- Do not stop abruptly in ischaemic heart disease', sources: [
        { kind: 'books', id: 'book-1', title: LONG_SOURCE },
        { kind: 'books', id: 'book-2', title: 'Braunwald\u2019s Heart Disease: A Textbook of Cardiovascular Medicine' }
      ] },
      { kind: 'web', status: 'complete', text: 'Recent guidance keeps the same three agents and adds SGLT2 inhibitors alongside them.', sources: [
        { kind: 'web', id: 'web-1', title: 'ESC Guidelines for the diagnosis and treatment of acute and chronic heart failure, 2021 update', url: 'https://www.escardio.org/Guidelines/Clinical-Practice-Guidelines/Acute-and-Chronic-Heart-Failure-2021-Update-with-a-very-long-path-segment' },
        { kind: 'web', id: 'web-2', title: 'Beta-blockers in heart failure: review', url: 'https://pubmed.ncbi.nlm.nih.gov/12345678/' }
      ], images: [
        { url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Heart_diagram.png/320px-Heart_diagram.png', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Heart_diagram.png', caption: 'Diagram of the heart chambers and valves, with a caption long enough to wrap onto a second line on a phone.' }
      ] }
    ] }
  ],
  'conv-group-0003': [
    { id: 'msg-user-0002', seq: '000001', role: 'user', senderType: 'user', senderId: 'peer-priya', senderName: 'Priya Raman', text: 'Has anyone compared the latest ESC update on SGLT2 timing with the book chapter?', includeWeb: false, sections: [], status: 'complete', createdAt: NOW - 7200e3 },
    { id: 'msg-user-0003', seq: '000002', role: 'user', senderType: 'user', senderId: 'audit-user', senderName: 'Audit User', text: '@medeula summarise what the books say about starting SGLT2 inhibitors early', includeWeb: false, sections: [], status: 'complete', createdAt: NOW - 7100e3 },
    { id: 'msg-asst-0002', seq: '000003', role: 'assistant', senderType: 'assistant', senderId: 'medeula', senderName: 'medeula', text: '', includeWeb: false, status: 'complete', createdAt: NOW - 7000e3, sections: [
      { kind: 'books', status: 'complete', text: 'The indexed books support starting an SGLT2 inhibitor early in HFrEF, once the patient is stable.', sources: [ { kind: 'books', id: 'book-3', title: 'Current Diagnosis & Treatment: Cardiology' } ] }
    ] }
  ]
};

function corsHeaders(req) {
  return {
    'access-control-allow-origin': req.headers().origin ?? '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? 'content-type,authorization',
    'access-control-max-age': '600',
    vary: 'Origin'
  };
}
async function mockApi(route, req, cfg, apiLog) {
  const { pathname } = new URL(req.url());
  apiLog.push(`${req.method()} ${pathname}`);
  const headers = corsHeaders(req);
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
  const reply = (body, status = 200) => route.fulfill({ status, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (pathname.endsWith('/api/health')) return reply({ ok: true, webAvailable: false });
  if (pathname.endsWith('/api/profile')) {
    if (req.method() === 'GET') return reply(cfg.profileCompleted ? { completed: true, role: 'mbbs_student', ageBand: '18_24' } : { completed: false });
    return reply({ ok: true });
  }
  if (pathname.endsWith('/api/conversations')) return reply({ available: true, conversations: cfg.signedIn ? CONVS : [] });
  const messagesMatch = pathname.match(/\/api\/conversations\/([^/]+)\/messages$/);
  if (messagesMatch) return reply({ messages: MESSAGES[messagesMatch[1]] ?? [] });
  if (pathname.endsWith('/api/track')) return reply({ ok: true }, 202);
  return reply({ error: 'Not mocked by the UI audit.' }, 404);
}

// ---------- in-page audit (serialized into the page; must be self-contained) ----------
function pageAudit() {
  const vw = document.documentElement.clientWidth;
  const cs = (el) => getComputedStyle(el);
  const sel = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean);
    if (cls.length) s += `.${cls.slice(0, 3).join('.')}`;
    return s;
  };
  const txt = (el) => (el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const shown = (el) => {
    const s = cs(el);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const hasText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
  const uniq = (arr, max) => [...new Set(arr)].slice(0, max);
  const all = [...document.body.querySelectorAll('*')];
  const visible = all.filter(shown);
  const out = {};

  out.docScrollWidth = document.documentElement.scrollWidth;
  out.viewportWidth = vw;

  // 1. content running past the right edge of the viewport
  out.overflowRight = uniq(visible.filter((el) => el.getBoundingClientRect().right > vw + 0.5)
    .map((el) => { const r = el.getBoundingClientRect(); return `${sel(el)} right=${r.right.toFixed(0)} "${txt(el)}"`; }), 25);

  // 2. text smaller than 11px
  out.smallText = uniq(visible.filter((el) => hasText(el) && parseFloat(cs(el).fontSize) < 11)
    .map((el) => `${cs(el).fontSize} ${sel(el)} "${txt(el)}"`), 40);

  // 3. tap targets below 44px (Apple HIG / WCAG 2.5.5)
  const targets = [...document.body.querySelectorAll('button, a[href], input, select, textarea, label, [role="button"], [role="tab"]')]
    .filter((el) => shown(el) && !(el.matches('input[type="radio"], input[type="checkbox"]') && el.getBoundingClientRect().width < 4));
  out.smallTargets = uniq(targets.map((el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), s: sel(el), t: txt(el) }; })
    .filter((x) => x.w < 44 || x.h < 44).map((x) => `${x.w}x${x.h} ${x.s} "${x.t}"`), 60);

  // 4. form controls under 16px (iOS Safari zooms the page on focus)
  out.inputsUnder16px = uniq([...document.body.querySelectorAll('input, select, textarea')]
    .filter((el) => shown(el) && !el.matches('[type="radio"], [type="checkbox"]') && parseFloat(cs(el).fontSize) < 16)
    .map((el) => `${cs(el).fontSize} ${sel(el)} "${txt(el)}"`), 20);

  // 5. WCAG text contrast (approximate: walks up the tree to find the painted background)
  const parse = (value) => {
    const m = value && value.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
  const bgBehind = (el) => {
    const layers = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const c = parse(cs(n).backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  };
  const lum = (c) => { const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const low = [];
  for (const el of visible) {
    if (!hasText(el) || el.disabled) continue;
    const s = cs(el);
    const fg0 = parse(s.color);
    if (!fg0 || fg0.a === 0) continue;
    const bg = bgBehind(el);
    const fg = fg0.a < 1 ? over(fg0, bg) : fg0;
    const size = parseFloat(s.fontSize);
    const bold = parseInt(s.fontWeight, 10) >= 700;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    const ratio = contrast(fg, bg);
    if (ratio < need) low.push(`${ratio.toFixed(2)}:1 need ${need} ${size}px fg=${s.color} bg=${`${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)}`} ${sel(el)} "${txt(el)}"`);
  }
  out.lowContrast = uniq(low, 40);

  // 6. clipped or truncated text
  out.clipped = uniq(visible.filter((el) => hasText(el) && cs(el).display !== 'inline' && cs(el).overflow !== 'visible'
      && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1))
    .map((el) => `${sel(el)} sw=${el.scrollWidth}/${el.clientWidth} sh=${el.scrollHeight}/${el.clientHeight} "${txt(el)}"`), 30);
  out.ellipsized = uniq(visible.filter((el) => cs(el).textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1)
    .map((el) => `${sel(el)} "${txt(el)}"`), 30);

  // 7. geometry of key blocks: [left, right, top, bottom, width]
  const R = (selector) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return [Math.round(r.left * 10) / 10, Math.round(r.right * 10) / 10, Math.round(r.top), Math.round(r.bottom), Math.round(r.width)];
  };
  out.rects = Object.fromEntries([
    '.landing-header', '.landing-header .brand', '.landing-header-actions', '.landing-badge', '.theme-toggle',
    '.landing-intro', 'h1', '.landing-highlights', '.landing-card', '.landing-signin-slot', '.google-signin-wrap',
    '.google-signin-wrap iframe', '.landing-footer', '.disclaimer', '.onboarding-card', '.role-cards', '.onboarding-submit',
    '.topbar', '.topbar-left', '.topbar-actions', '.model-pill', '.room-action-btn', '.group-trigger-btn', '.mobile-menu',
    '.sidebar', '.welcome', '.suggestions', '.composer-area', '.composer', '.mode-help', '.message-list',
    '.user-message', '.assistant-answer', '.answer-section', '.source-card', '.web-images', '.web-image-card',
    '.group-popover', '.room-members-bar', '.room-leave-btn', '.mention-pill', '.composer-toolbar'
  ].map((s) => [s, R(s)]));

  // 8. theme and platform hints
  out.theme = {
    attr: document.documentElement.dataset.theme ?? null,
    colorScheme: cs(document.documentElement).colorScheme,
    bodyBg: cs(document.body).backgroundColor,
    bodyColor: cs(document.body).color
  };
  out.viewportMeta = document.querySelector('meta[name="viewport"]')?.content ?? null;
  out.googleWrapBg = document.querySelector('.google-signin-wrap') ? cs(document.querySelector('.google-signin-wrap')).backgroundColor : null;

  // 9. viewport-height units (iOS Safari toolbar issue)
  const vhRules = [];
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.cssRules && rule.selectorText === undefined) walk(rule.cssRules);
      else if (rule.style && /\d(vh|dvh|svh|lvh)\b/.test(rule.style.cssText)) vhRules.push(`${rule.selectorText}: ${rule.style.cssText.slice(0, 140)}`);
    }
  };
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* cross-origin sheet */ } }
  out.viewportUnitRules = uniq(vhRules, 20);
  return out;
}

// ---------- run matrix ----------
function deviceOptions(device) {
  if (device === 'desktop') return { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
  const options = { ...devices[device] };
  delete options.defaultBrowserType;
  return options;
}
const RUNS = [];
for (const target of TARGETS) {
  for (const theme of ['light', 'dark']) {
    RUNS.push({ target, theme, state: 'landing', device: 'iPhone 14' });
    RUNS.push({ target, theme, state: 'landing', device: 'iPhone SE' });
    RUNS.push({ target, theme, state: 'landing', device: 'desktop' });
    RUNS.push({ target, theme, state: 'chat', device: 'iPhone 14' });
    RUNS.push({ target, theme, state: 'drawer', device: 'iPhone 14' });
    RUNS.push({ target, theme, state: 'onboarding', device: 'iPhone 14' });
    RUNS.push({ target, theme, state: 'chat', device: 'desktop' });
    if (target === 'local') {
      RUNS.push({ target, theme, state: 'popover', device: 'iPhone 14' });
      RUNS.push({ target, theme, state: 'answer', device: 'iPhone 14' });
      RUNS.push({ target, theme, state: 'answer', device: 'desktop' });
      RUNS.push({ target, theme, state: 'group', device: 'iPhone 14' });
    }
  }
  RUNS.push({ target, theme: 'system-dark', state: 'landing', device: 'iPhone 14' });
}
const DEEP_LINKS = { answer: 'conv-direct-0001', group: 'conv-group-0003' };

async function runOne(run, browsers) {
  const { target, theme, state, device } = run;
  const engine = device === 'desktop' ? 'chromium' : 'webkit';
  const url = target === 'live' ? LIVE_URL : LOCAL_URL;
  const origin = new URL(url).origin;
  const slug = `${target}-${engine}-${device.replace(/\s+/g, '')}-${theme}-${state}`;
  const context = await browsers[engine].newContext({
    ...deviceOptions(device), locale: 'en-IN', timezoneId: 'Asia/Kolkata',
    colorScheme: theme.includes('dark') ? 'dark' : 'light'
  });
  const signedIn = ['chat', 'drawer', 'onboarding', 'popover', 'answer', 'group'].includes(state);
  const deepLink = DEEP_LINKS[state];
  const initTheme = theme.startsWith('system') ? null : theme;
  await context.addInitScript(({ initTheme, signedIn, authValue }) => {
    try {
      if (initTheme) localStorage.setItem('pluto-theme-v1', initTheme);
      if (signedIn) localStorage.setItem('pluto-google-auth-v1', authValue);
    } catch { /* storage unavailable */ }
  }, { initTheme, signedIn, authValue: AUTH_VALUE });

  const apiLog = [];
  const blocked = [];
  const cfg = { signedIn, profileCompleted: state !== 'onboarding' };
  await context.route('**/*', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.pathname.includes('/api/')) return mockApi(route, req, cfg, apiLog);
    if (u.origin === origin || u.protocol === 'data:' || u.protocol === 'blob:'
      || /(^|\.)(google\.com|gstatic\.com|googleapis\.com|googleusercontent\.com|wikimedia\.org)$/.test(u.hostname)) return route.continue();
    blocked.push(`${req.method()} ${u.origin}${u.pathname}`);
    return route.abort();
  });

  const page = await context.newPage();
  const consoleMsgs = [];
  const pageErrors = [];
  const failed = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consoleMsgs.push(`${m.type()}: ${m.text().slice(0, 240)}`); });
  page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 240)));
  page.on('requestfailed', (r) => { const u = new URL(r.url()); if (u.origin === origin) failed.push(`${r.method()} ${u.pathname} ${r.failure()?.errorText ?? ''}`); });

  const t0 = Date.now();
  await page.goto(deepLink ? `${url}chat/${deepLink}` : url, { waitUntil: 'load', timeout: 60000 });
  const readySel = state === 'landing' ? '.landing-card' : state === 'onboarding' ? '.onboarding-card' : '.topbar';
  await page.waitForSelector(readySel, { state: 'visible', timeout: 30000 });
  if (deepLink) await page.waitForSelector('.assistant-answer', { state: 'visible', timeout: 30000 });
  await page.waitForTimeout(2500);
  if (state === 'popover') {
    await page.click('.group-trigger-btn');
    await page.waitForSelector('.group-popover', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(600);
  }

  const result = { run: slug, url, loadMs: Date.now() - t0, blocked: [...new Set(blocked)], apiLog: [...new Set(apiLog)], consoleMsgs: [...new Set(consoleMsgs)], pageErrors: [...new Set(pageErrors)], failed: [...new Set(failed)] };
  result.main = await page.evaluate(pageAudit);
  if (process.env.PROBE) {
    result.probe = await page.evaluate((sels) => sels.map((s) => {
      const el = document.querySelector(s);
      if (!el) return [s, null];
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return [s, { ws: cs.whiteSpace, disp: cs.display, minW: cs.minWidth, flex: cs.flex, w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y), text: el.textContent.slice(0, 40) }];
    }), JSON.parse(process.env.PROBE));
    console.log(`${slug} PROBE ${JSON.stringify(result.probe)}`);
  }
  await page.screenshot({ path: `${SHOTS}/${slug}-viewport.png` });
  await page.screenshot({ path: `${SHOTS}/${slug}-full.png`, fullPage: true });
  if (state === 'drawer') {
    await page.click('.mobile-menu');
    await page.waitForTimeout(900);
    result.drawer = await page.evaluate(pageAudit);
    await page.screenshot({ path: `${SHOTS}/${slug}-drawer.png` });
  }
  await context.close();
  return result;
}

const server = TARGETS.includes('local') ? await startStaticServer(LOCAL_DIR, LOCAL_PORT) : null;
const browsers = {
  webkit: await webkit.launch(),
  chromium: await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  }),
};
const results = [];
try {
  for (const run of RUNS) {
    if (ONLY_STATES && !ONLY_STATES.includes(run.state)) continue;
    try {
      const res = await runOne(run, browsers);
      results.push(res);
      const m = res.main;
      console.log(`${res.run}: overflowRight=${m.overflowRight.length} smallText=${m.smallText.length} smallTargets=${m.smallTargets.length} lowContrast=${m.lowContrast.length} clipped=${m.clipped.length} inputs<16=${m.inputsUnder16px.length} docW=${m.docScrollWidth}/${m.viewportWidth} errors=${res.pageErrors.length} consoleErr=${res.consoleMsgs.length} blocked=${res.blocked.length}`);
    } catch (error) {
      results.push({ run: `${run.target}-${run.device}-${run.theme}-${run.state}`, error: String(error).slice(0, 400) });
      console.log(`FAILED ${run.target} ${run.device} ${run.theme} ${run.state}: ${String(error).slice(0, 200)}`);
    }
  }
} finally {
  await browsers.webkit.close();
  await browsers.chromium.close();
  if (server) server.close();
  fs.writeFileSync(OUT_FILE, JSON.stringify(results, null, 2));
  console.log(`wrote ${results.length} results to ${OUT_FILE}`);
}
