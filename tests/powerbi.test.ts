import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("Power BI artifacts stay aligned with analytics Table Storage schema", () => {
  const analyticsSource = read("api/src/server/analytics.ts");
  const initScript = read("api/scripts/analytics-init.mjs");

  const expectedTables = ["plutousers", "plutosessions", "plutoactivity", "plutoanalytics", "plutofeedback", "plutoevents"];

  it("pre-creates all six analytics tables in analytics-init.mjs", () => {
    for (const table of expectedTables) {
      expect(analyticsSource).toContain(`"${table}"`);
      expect(initScript).toContain(`"${table}"`);
    }
  });

  const expectedColumns: Record<string, { file: string; columns: string[] }> = {
    plutousers: {
      file: "powerbi/queries/01_plutousers.pq",
      columns: ["userId", "userEmail", "role", "ageBand", "profileCompletedAt", "profileUpdatedAt", "firstSeenAt", "firstSeenDate", "lastSessionAt", "lastSessionDate", "firstQueryAt", "device", "locale", "timeZone"]
    },
    plutosessions: {
      file: "powerbi/queries/02_plutosessions.pq",
      columns: ["userId", "sessionId", "startedAt", "startDate", "lastHeartbeatAt", "activeSeconds", "endedAt", "endReason", "isNewUser", "isReturningUser", "daysSinceLastVisit", "daysSinceFirstSeen", "role", "ageBand", "device", "locale", "timeZone"]
    },
    plutoactivity: {
      file: "powerbi/queries/03_plutoactivity.pq",
      columns: ["userId", "activityDate", "lastActiveAt", "daysSinceFirstSeen", "role", "ageBand", "hadSession", "hadQuery"]
    },
    plutoanalytics: {
      file: "powerbi/queries/04_plutoanalytics.pq",
      columns: ["userId", "createdAt", "messageId", "sessionId", "conversationId", "role", "ageBand", "isFirstQuery", "daysSinceFirstSeen", "includeWeb", "questionLength", "historyCount", "status", "durationMs", "timeToFirstTokenMs", "bookHits", "webHits", "noEvidence", "answerChars", "errorSections", "inputTokens", "outputTokens", "deployment"]
    },
    plutofeedback: {
      file: "powerbi/queries/05_plutofeedback.pq",
      columns: ["userId", "messageId", "sessionId", "conversationId", "feedback", "reason", "previousFeedback", "changeCount", "includeWeb", "role", "ageBand", "date", "createdAt", "updatedAt"]
    },
    plutoevents: {
      file: "powerbi/queries/06_plutoevents.pq",
      columns: ["userId", "sessionId", "eventName", "detail", "includeWeb", "createdAt"]
    }
  };

  it.each(Object.entries(expectedColumns))("expands every schema column for %s", (table, { file, columns }) => {
    const pq = read(file);
    expect(pq).toContain(`Source{[Name="${table}"]}[Data]`);
    expect(pq).toContain("StorageAccountName");
    for (const column of columns) {
      expect(pq).toContain(`"${column}"`);
    }
  });

  it("includes calendar Date query, parameter query, and DAX measures", () => {
    expect(read("powerbi/queries/00_StorageAccountName.pq")).toContain("IsParameterQuery=true");
    expect(read("powerbi/queries/07_Date.pq")).toContain("List.Dates");
    const dax = read("powerbi/measures.dax");
    for (const measure of ["Active Users (DAU)", "New Users", "D1 Retention", "D7 Retention", "D30 Retention", "Helpful Rate", "No-Evidence Rate", "USERELATIONSHIP"]) {
      expect(dax).toContain(measure);
    }
  });
});
