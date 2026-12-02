import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("Evidence.dev analytics dashboard stays aligned with Table Storage schema", () => {
  const analyticsSource = read("api/src/server/analytics.ts");
  const initScript = read("api/scripts/analytics-init.mjs");
  const exportScript = read("api/scripts/analytics-export.mjs");

  const expectedTables: Record<string, string[]> = {
    plutousers: ["userId", "userEmail", "role", "ageBand", "profileCompletedAt", "profileUpdatedAt", "firstSeenAt", "firstSeenDate", "lastSessionAt", "lastSessionDate", "firstQueryAt", "device", "locale", "timeZone"],
    plutosessions: ["userId", "sessionId", "startedAt", "startDate", "lastHeartbeatAt", "activeSeconds", "endedAt", "endReason", "isNewUser", "isReturningUser", "daysSinceLastVisit", "daysSinceFirstSeen", "role", "ageBand", "device", "locale", "timeZone"],
    plutoactivity: ["userId", "activityDate", "lastActiveAt", "daysSinceFirstSeen", "role", "ageBand", "hadSession", "hadQuery"],
    plutoanalytics: ["userId", "createdAt", "messageId", "sessionId", "conversationId", "role", "ageBand", "isFirstQuery", "daysSinceFirstSeen", "includeWeb", "questionLength", "historyCount", "status", "durationMs", "timeToFirstTokenMs", "bookHits", "webHits", "noEvidence", "answerChars", "errorSections", "inputTokens", "outputTokens", "deployment"],
    plutofeedback: ["userId", "messageId", "sessionId", "conversationId", "feedback", "reason", "previousFeedback", "changeCount", "includeWeb", "role", "ageBand", "date", "createdAt", "updatedAt"],
    plutoevents: ["userId", "sessionId", "eventName", "detail", "includeWeb", "createdAt"]
  };

  it("keeps all six tables consistent across backend, scripts, and DuckDB sources", () => {
    for (const table of Object.keys(expectedTables)) {
      expect(analyticsSource).toContain(`"${table}"`);
      expect(initScript).toContain(`"${table}"`);
      expect(exportScript).toContain(`${table}:`);
    }
  });

  it.each(Object.entries(expectedTables))("exports and types every schema column for %s", (table, columns) => {
    const sql = read(`analytics/sources/medeula/${table}.sql`);
    expect(sql).toContain(`'data/${table}.csv'`);
    for (const column of columns) {
      expect(exportScript).toContain(`"${column}"`);
      expect(sql).toContain(`'${column}':`);
    }
  });

  it("configures Evidence DuckDB source and dashboard pages", () => {
    expect(read("analytics/evidence.config.yaml")).toContain("@evidence-dev/duckdb");
    expect(read("analytics/sources/medeula/connection.yaml")).toContain("type: duckdb");

    const overview = read("analytics/pages/index.md");
    const retention = read("analytics/pages/retention.md");
    const quality = read("analytics/pages/quality-latency.md");

    expect(overview).toContain("medeula.plutousers");
    expect(overview).toContain("medeula.plutoactivity");
    expect(overview).toContain("medeula.plutoanalytics");
    expect(overview).toContain("medeula.plutofeedback");

    expect(retention).toContain("medeula.plutosessions");
    expect(retention).toContain("medeula.plutoevents");
    expect(retention).toContain("D1 Retention");
    expect(retention).toContain("D7 Retention");

    expect(quality).toContain("PERCENTILE_CONT(0.95)");
    expect(quality).toContain("medeula.plutofeedback");
  });
});
