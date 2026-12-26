import { appendFile, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ROBOTS_PATH = join(ROOT, "apps", "frontend", "web", "public", "robots.txt");
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1"]);
const REQUEST_TIMEOUT_MS = 10_000;

export const DEFAULT_ATTEMPTS = 5;
export const DEFAULT_DELAY_MS = 10_000;

/**
 * Returns the origin of a deployed URL. Production must use https. Plain http is accepted only on loopback so the
 * same checks can run against a local build.
 */
export function originOf(value, name) {
  let url;
  try {
    url = new URL(value ?? "");
  } catch {
    throw new Error(`${name} must be an absolute URL.`);
  }
  const loopbackHttp = url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !loopbackHttp) {
    throw new Error(`${name} must be an https URL.`);
  }
  return url.origin;
}

/** True when connect-src (or default-src, if connect-src is absent) lists the exact origin. */
export function cspAllowsConnect(policy, origin) {
  if (!policy) return false;
  const directives = new Map();
  for (const part of policy.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name && !directives.has(name.toLowerCase())) directives.set(name.toLowerCase(), sources);
  }
  return (directives.get("connect-src") ?? directives.get("default-src") ?? []).includes(origin);
}

const normalizeText = (text) => text.replace(/\r\n?/g, "\n").trim();

export function robotsMatches(body, expected) {
  return normalizeText(body) === normalizeText(expected);
}

function timedFetch(fetchImpl, url, init = {}) {
  return fetchImpl(url, { redirect: "follow", ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

async function discard(response) {
  await response.body?.cancel().catch(() => undefined);
}

function expectStatus(response, status) {
  if (response.status !== status) throw new Error(`HTTP ${response.status}, expected ${status}`);
}

function expectHtml(response) {
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("text/html")) throw new Error(`content-type is ${type || "missing"}, expected text/html`);
}

function expectHeader(response, name, expected) {
  const actual = response.headers.get(name);
  if (actual !== expected) throw new Error(`${name} is ${actual ?? "missing"}, expected ${expected}`);
}

function buildChecks({ site, api, robotsText, fetchImpl }) {
  return [
    {
      name: "Landing page serves HTML",
      run: async () => {
        const response = await timedFetch(fetchImpl, `${site}/`);
        expectStatus(response, 200);
        expectHtml(response);
        if (!(await response.text()).includes("<html")) throw new Error("body is not an HTML document");
        return "200 text/html";
      }
    },
    {
      name: "Content Security Policy allows the API origin",
      run: async () => {
        const response = await timedFetch(fetchImpl, `${site}/`);
        expectStatus(response, 200);
        await discard(response);
        if (!cspAllowsConnect(response.headers.get("content-security-policy"), api)) {
          throw new Error(`connect-src does not include ${api}`);
        }
        return `connect-src includes ${api}`;
      }
    },
    {
      name: "Case and review routes serve HTML",
      run: async () => {
        for (const path of ["/cases/", "/review/"]) {
          const response = await timedFetch(fetchImpl, `${site}${path}`);
          expectStatus(response, 200);
          expectHtml(response);
          await discard(response);
        }
        return "/cases/ and /review/ return 200";
      }
    },
    {
      name: "robots.txt matches the repository copy",
      run: async () => {
        const response = await timedFetch(fetchImpl, `${site}/robots.txt`);
        expectStatus(response, 200);
        // A missing file falls back to the app's HTML shell, which is easy to mistake for a real robots.txt.
        if ((response.headers.get("content-type") ?? "").includes("text/html")) {
          await discard(response);
          throw new Error("returned HTML instead of robots.txt; the file is probably missing from the release");
        }
        if (!robotsMatches(await response.text(), robotsText)) {
          throw new Error("live robots.txt differs from apps/frontend/web/public/robots.txt");
        }
        return "live copy matches";
      }
    },
    {
      name: "API health answers the site origin",
      run: async () => {
        const response = await timedFetch(fetchImpl, `${api}/api/health`, { headers: { Origin: site } });
        expectStatus(response, 200);
        const body = await response.json();
        if (body?.status !== "ok") throw new Error(`status is ${body?.status ?? "missing"}, expected ok`);
        expectHeader(response, "access-control-allow-origin", site);
        return `status ok, CORS allows ${site}`;
      }
    },
    {
      name: "API preflight allows the site origin",
      run: async () => {
        const response = await timedFetch(fetchImpl, `${api}/api/chat`, {
          method: "OPTIONS",
          headers: {
            Origin: site,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization, content-type"
          }
        });
        expectStatus(response, 204);
        expectHeader(response, "access-control-allow-origin", site);
        const methods = (response.headers.get("access-control-allow-methods") ?? "").split(",").map((m) => m.trim());
        if (!methods.includes("POST")) throw new Error("access-control-allow-methods does not include POST");
        return "204 with CORS for POST";
      }
    },
    {
      name: "Anonymous profile requests get 401",
      run: async () => {
        const response = await timedFetch(fetchImpl, `${api}/api/profile`, { headers: { Origin: site } });
        expectStatus(response, 401);
        await discard(response);
        return "401 without a token";
      }
    }
  ];
}

// Node reports network failures as "fetch failed" with the real reason (for example ECONNREFUSED) in `cause`.
function describeError(error) {
  if (!(error instanceof Error)) return String(error);
  const code = error.cause?.code;
  return code ? `${error.message} (${code})` : error.message;
}

async function attempt(check, { attempts, delayMs, sleep }) {
  let detail = "";
  for (let number = 1; number <= attempts; number += 1) {
    try {
      return { name: check.name, ok: true, attempts: number, detail: await check.run() };
    } catch (error) {
      detail = describeError(error);
      if (number < attempts) await sleep(delayMs);
    }
  }
  return { name: check.name, ok: false, attempts, detail };
}

export async function runSmokeChecks({
  siteUrl,
  apiUrl,
  robotsText,
  fetchImpl = fetch,
  attempts = DEFAULT_ATTEMPTS,
  delayMs = DEFAULT_DELAY_MS,
  sleep = delay
}) {
  const site = originOf(siteUrl, "PLUTO_FRONTEND_URL");
  const api = originOf(apiUrl, "NEXT_PUBLIC_API_BASE_URL");
  const results = [];
  for (const check of buildChecks({ site, api, robotsText, fetchImpl })) {
    results.push(await attempt(check, { attempts, delayMs, sleep }));
  }
  const failed = results.filter((result) => !result.ok).length;
  return { results, passed: results.length - failed, failed };
}

function summaryMarkdown({ results, passed, failed }) {
  const rows = results.map((result) => {
    const detail = result.detail.replace(/\|/g, "\\|");
    return `| ${result.ok ? "Pass" : "Fail"} | ${result.name} | ${detail} |`;
  });
  return [
    "## Production smoke test",
    "",
    `${passed} passed, ${failed} failed.`,
    "",
    "| Result | Check | Detail |",
    "| --- | --- | --- |",
    ...rows,
    ""
  ].join("\n");
}

export async function main({
  env = process.env,
  fetchImpl = fetch,
  log = console.log,
  attempts,
  delayMs,
  sleep
} = {}) {
  let outcome;
  try {
    const robotsText = await readFile(ROBOTS_PATH, "utf8");
    outcome = await runSmokeChecks({
      siteUrl: env.PLUTO_FRONTEND_URL,
      apiUrl: env.NEXT_PUBLIC_API_BASE_URL,
      robotsText,
      fetchImpl,
      attempts,
      delayMs,
      sleep
    });
  } catch (error) {
    log(`Production smoke test could not start: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  for (const result of outcome.results) {
    const label = result.ok ? "PASS" : "FAIL";
    const plural = result.attempts === 1 ? "attempt" : "attempts";
    const tries = result.ok
      ? (result.attempts > 1 ? ` (attempt ${result.attempts})` : "")
      : ` (after ${result.attempts} ${plural})`;
    log(`${label}  ${result.name}${tries}: ${result.detail}`);
  }
  log(`Production smoke test: ${outcome.passed} passed, ${outcome.failed} failed.`);
  if (env.GITHUB_STEP_SUMMARY) {
    await appendFile(env.GITHUB_STEP_SUMMARY, summaryMarkdown(outcome));
  }
  return outcome.failed === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
