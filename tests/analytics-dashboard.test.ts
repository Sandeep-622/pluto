import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANALYTICS_TABLES } from "../apps/api/scripts/analytics-tables.mjs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("Evidence.dev analytics dashboard stays aligned with Table Storage schema", () => {
  const analyticsSource = read("apps/api/src/server/analytics.ts");

  it("keeps all six tables consistent across backend and shared schema", () => {
    expect(Object.keys(ANALYTICS_TABLES)).toEqual([
      "plutousers",
      "plutosessions",
      "plutoactivity",
      "plutoanalytics",
      "plutofeedback",
      "plutoevents"
    ]);
    for (const table of Object.keys(ANALYTICS_TABLES)) {
      expect(analyticsSource).toContain(`"${table}"`);
    }
  });

  it.each(Object.entries(ANALYTICS_TABLES))("types every shared schema column for %s", (table, specs) => {
    const sql = read(`apps/analytics/sources/medeula/${table}.sql`);
    expect(sql).toContain(`'data/${table}.csv'`);
    for (const spec of specs) {
      const [column] = spec.split("=");
      expect(sql).toContain(`'${column}':`);
    }
  });

  it("configures Evidence DuckDB source and dashboard pages", () => {
    expect(read("apps/analytics/evidence.config.yaml")).toContain("@evidence-dev/duckdb");
    expect(read("apps/analytics/sources/medeula/connection.yaml")).toContain("type: duckdb");

    const overview = read("apps/analytics/pages/index.md");
    const retention = read("apps/analytics/pages/retention.md");
    const quality = read("apps/analytics/pages/quality-latency.md");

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
