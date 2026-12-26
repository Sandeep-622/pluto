import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  cspAllowsConnect,
  main,
  originOf,
  robotsMatches,
  runSmokeChecks
} from "../scripts/smoke-production.mjs";

const SITE = "https://site.example.test";
const API = "https://api.example.test";
const ROBOTS = "User-agent: *\nAllow: /\n";
const DEFAULT_CSP = `default-src 'self'; connect-src 'self' ${API}`;
const HTML = { "content-type": "text/html; charset=utf-8" };

type FakeOptions = {
  csp?: string | null;
  robots?: string;
  robotsAsHtml?: boolean;
  allowOrigin?: string;
  anonymousProfileStatus?: number;
  landingBusyResponses?: number;
};

// A healthy site and API. Each option breaks one thing so a test can see which check notices.
function fakeProduction(options: FakeOptions = {}) {
  const calls: string[] = [];
  let busy = options.landingBusyResponses ?? 0;
  const csp = options.csp === undefined ? DEFAULT_CSP : options.csp;
  const allowOrigin = options.allowOrigin ?? SITE;
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url.origin}${url.pathname}`);
    if (url.origin === SITE) {
      if (url.pathname === "/") {
        if (busy > 0) {
          busy -= 1;
          return new Response("busy", { status: 503 });
        }
        return new Response("<!doctype html><html></html>", {
          status: 200,
          headers: csp === null ? HTML : { ...HTML, "content-security-policy": csp }
        });
      }
      if (url.pathname === "/cases/" || url.pathname === "/review/") {
        return new Response("<!doctype html><html></html>", { status: 200, headers: HTML });
      }
      if (url.pathname === "/robots.txt") {
        if (options.robotsAsHtml) return new Response("<!doctype html><html></html>", { status: 200, headers: HTML });
        return new Response(options.robots ?? ROBOTS, { status: 200, headers: { "content-type": "text/plain" } });
      }
    }
    if (url.origin === API) {
      if (url.pathname === "/api/health") {
        return new Response(JSON.stringify({ status: "ok", webAvailable: true }), {
          status: 200,
          headers: { "content-type": "application/json", "access-control-allow-origin": allowOrigin, vary: "Origin" }
        });
      }
      if (url.pathname === "/api/chat" && method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: { "access-control-allow-origin": allowOrigin, "access-control-allow-methods": "GET, POST, OPTIONS" }
        });
      }
      if (url.pathname === "/api/profile") {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: options.anonymousProfileStatus ?? 401,
          headers: { "content-type": "application/json" }
        });
      }
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

const noWait = async () => undefined;
const checkOptions = { siteUrl: SITE, apiUrl: API, robotsText: ROBOTS, attempts: 2, delayMs: 0, sleep: noWait };
const failedNames = (results: { name: string; ok: boolean }[]) => results.filter((result) => !result.ok).map((result) => result.name);

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("production smoke checks", () => {
  it("passes all seven checks against a healthy site and API", async () => {
    const outcome = await runSmokeChecks({ ...checkOptions, fetchImpl: fakeProduction().fetchImpl });
    expect(outcome.results).toHaveLength(7);
    expect(outcome.failed).toBe(0);
    expect(outcome.results.every((result) => result.ok && result.attempts === 1)).toBe(true);
  });

  it("sends only GET and OPTIONS requests", async () => {
    const { fetchImpl, calls } = fakeProduction();
    await runSmokeChecks({ ...checkOptions, fetchImpl });
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((call) => call.startsWith("GET ") || call.startsWith("OPTIONS "))).toBe(true);
  });

  it("fails the CSP check when connect-src does not list the API origin", async () => {
    const outcome = await runSmokeChecks({
      ...checkOptions,
      fetchImpl: fakeProduction({ csp: "default-src 'self'; connect-src 'self'" }).fetchImpl
    });
    expect(failedNames(outcome.results)).toEqual(["Content Security Policy allows the API origin"]);
    expect(outcome.results[1]).toMatchObject({ ok: false, attempts: 2, detail: `connect-src does not include ${API}` });
  });

  it("fails the CSP check when the header is missing", async () => {
    const outcome = await runSmokeChecks({ ...checkOptions, fetchImpl: fakeProduction({ csp: null }).fetchImpl });
    expect(failedNames(outcome.results)).toEqual(["Content Security Policy allows the API origin"]);
  });

  it("fails the robots check when the live file differs from the repository copy", async () => {
    const outcome = await runSmokeChecks({
      ...checkOptions,
      fetchImpl: fakeProduction({ robots: "User-agent: *\nDisallow: /\n" }).fetchImpl
    });
    expect(failedNames(outcome.results)).toEqual(["robots.txt matches the repository copy"]);
  });

  it("explains when robots.txt is missing and the site returns its HTML fallback", async () => {
    const outcome = await runSmokeChecks({
      ...checkOptions,
      fetchImpl: fakeProduction({ robotsAsHtml: true }).fetchImpl
    });
    expect(outcome.results.find((result) => result.name === "robots.txt matches the repository copy")).toMatchObject({
      ok: false,
      detail: "returned HTML instead of robots.txt; the file is probably missing from the release"
    });
  });

  it("fails the CORS checks when the API does not echo the site origin", async () => {
    const outcome = await runSmokeChecks({
      ...checkOptions,
      fetchImpl: fakeProduction({ allowOrigin: "https://other.example.test" }).fetchImpl
    });
    expect(failedNames(outcome.results)).toEqual([
      "API health answers the site origin",
      "API preflight allows the site origin"
    ]);
  });

  it("fails the auth gate check when an anonymous profile request succeeds", async () => {
    const outcome = await runSmokeChecks({
      ...checkOptions,
      fetchImpl: fakeProduction({ anonymousProfileStatus: 200 }).fetchImpl
    });
    expect(failedNames(outcome.results)).toEqual(["Anonymous profile requests get 401"]);
  });

  it("retries a transient failure and passes on a later attempt", async () => {
    const outcome = await runSmokeChecks({
      ...checkOptions,
      fetchImpl: fakeProduction({ landingBusyResponses: 1 }).fetchImpl
    });
    expect(outcome.results[0]).toMatchObject({ name: "Landing page serves HTML", ok: true, attempts: 2 });
    expect(outcome.failed).toBe(0);
  });

  it("includes the network error code when a request cannot connect", async () => {
    const refused = (async () => {
      throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
    }) as unknown as typeof fetch;
    const outcome = await runSmokeChecks({ ...checkOptions, fetchImpl: refused });
    expect(outcome.results[0]).toMatchObject({ ok: false, detail: "fetch failed (ECONNREFUSED)" });
  });

  it("reports a check as failed after every attempt", async () => {
    const outcome = await runSmokeChecks({
      ...checkOptions,
      fetchImpl: fakeProduction({ landingBusyResponses: 99 }).fetchImpl
    });
    expect(outcome.results[0]).toMatchObject({
      name: "Landing page serves HTML",
      ok: false,
      attempts: 2,
      detail: "HTTP 503, expected 200"
    });
  });
});

describe("originOf", () => {
  it("accepts https and loopback http and returns the origin", () => {
    expect(originOf(`${SITE}/`, "PLUTO_FRONTEND_URL")).toBe(SITE);
    expect(originOf("http://127.0.0.1:3100/", "PLUTO_FRONTEND_URL")).toBe("http://127.0.0.1:3100");
  });

  it("rejects missing or relative URLs and non-loopback http", () => {
    expect(() => originOf(undefined, "PLUTO_FRONTEND_URL")).toThrow("PLUTO_FRONTEND_URL must be an absolute URL.");
    expect(() => originOf("/relative", "NEXT_PUBLIC_API_BASE_URL")).toThrow("NEXT_PUBLIC_API_BASE_URL must be an absolute URL.");
    expect(() => originOf("http://site.example.test", "PLUTO_FRONTEND_URL")).toThrow("PLUTO_FRONTEND_URL must be an https URL.");
  });
});

describe("cspAllowsConnect", () => {
  it("matches the exact origin in connect-src", () => {
    expect(cspAllowsConnect(`default-src 'self'; connect-src 'self' ${API}; img-src *`, API)).toBe(true);
  });

  it("falls back to default-src when connect-src is absent", () => {
    expect(cspAllowsConnect(`default-src 'self' ${API}`, API)).toBe(true);
  });

  it("ignores other directives, look-alike hosts, and missing policies", () => {
    expect(cspAllowsConnect(`img-src ${API}; connect-src 'self'`, API)).toBe(false);
    expect(cspAllowsConnect(`connect-src ${API}.evil.example`, API)).toBe(false);
    expect(cspAllowsConnect(null, API)).toBe(false);
  });

  it("uses the first occurrence of a directive, as browsers do", () => {
    expect(cspAllowsConnect(`connect-src 'self'; connect-src ${API}`, API)).toBe(false);
  });
});

describe("robotsMatches", () => {
  it("ignores line endings and surrounding whitespace", () => {
    expect(robotsMatches("User-agent: *\r\nAllow: /\r\n\n", ROBOTS)).toBe(true);
  });

  it("detects content changes", () => {
    expect(robotsMatches("User-agent: *\nDisallow: /\n", ROBOTS)).toBe(false);
  });
});

describe("main", () => {
  const env = { PLUTO_FRONTEND_URL: SITE, NEXT_PUBLIC_API_BASE_URL: API };
  const quick = { attempts: 1, delayMs: 0, sleep: noWait };

  it("returns 0 and logs a passing summary when every check passes", async () => {
    const lines: string[] = [];
    const code = await main({ env, fetchImpl: fakeProduction().fetchImpl, log: (line) => lines.push(line), ...quick });
    expect(code).toBe(0);
    expect(lines.at(-1)).toBe("Production smoke test: 7 passed, 0 failed.");
  });

  it("returns 1 and names the failing check", async () => {
    const lines: string[] = [];
    const code = await main({
      env,
      fetchImpl: fakeProduction({ robots: "Disallow: /\n" }).fetchImpl,
      log: (line) => lines.push(line),
      ...quick
    });
    expect(code).toBe(1);
    expect(lines).toContain(
      "FAIL  robots.txt matches the repository copy (after 1 attempt): live robots.txt differs from apps/frontend/web/public/robots.txt"
    );
    expect(lines.at(-1)).toBe("Production smoke test: 6 passed, 1 failed.");
  });

  it("returns 1 with a clear message, before any request, when a URL is missing", async () => {
    const lines: string[] = [];
    const { fetchImpl, calls } = fakeProduction();
    const code = await main({ env: { NEXT_PUBLIC_API_BASE_URL: API }, fetchImpl, log: (line) => lines.push(line), ...quick });
    expect(code).toBe(1);
    expect(lines).toEqual(["Production smoke test could not start: PLUTO_FRONTEND_URL must be an absolute URL."]);
    expect(calls).toHaveLength(0);
  });

  it("appends a markdown table to GITHUB_STEP_SUMMARY", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pluto-smoke-"));
    tempDirs.push(dir);
    const summary = join(dir, "summary.md");
    await main({
      env: { ...env, GITHUB_STEP_SUMMARY: summary },
      fetchImpl: fakeProduction().fetchImpl,
      log: () => undefined,
      ...quick
    });
    const text = await readFile(summary, "utf8");
    expect(text).toContain("## Production smoke test");
    expect(text).toContain("| Pass | Anonymous profile requests get 401 | 401 without a token |");
  });
});
