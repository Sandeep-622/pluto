import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { TableClient } from "@azure/data-tables";

// Exports Azure Table Storage analytics tables to CSV files in analytics/data/
// for Evidence.dev + DuckDB ingestion.
// Usage: npm --prefix api run analytics:export
if (existsSync(".env")) process.loadEnvFile(".env");
const connection = process.env.ANALYTICS_STORAGE_CONNECTION_STRING?.trim() || process.env.AzureWebJobsStorage?.trim();
if (!connection) {
  throw new Error("Set ANALYTICS_STORAGE_CONNECTION_STRING (or AzureWebJobsStorage) in api/.env first.");
}

const allowInsecureConnection = connection.includes("http://") || connection.includes("DefaultEndpointsProtocol=http");

const schemas = {
  plutousers: [
    { name: "userId" },
    { name: "userEmail" },
    { name: "role" },
    { name: "ageBand" },
    { name: "profileCompletedAt" },
    { name: "profileUpdatedAt" },
    { name: "firstSeenAt" },
    { name: "firstSeenDate" },
    { name: "lastSessionAt" },
    { name: "lastSessionDate" },
    { name: "firstQueryAt" },
    { name: "device" },
    { name: "locale" },
    { name: "timeZone" }
  ],
  plutosessions: [
    { name: "userId" },
    { name: "sessionId" },
    { name: "startedAt" },
    { name: "startDate" },
    { name: "lastHeartbeatAt" },
    { name: "activeSeconds" },
    { name: "endedAt" },
    { name: "endReason" },
    { name: "isNewUser" },
    { name: "isReturningUser" },
    { name: "daysSinceLastVisit" },
    { name: "daysSinceFirstSeen" },
    { name: "role" },
    { name: "ageBand" },
    { name: "device" },
    { name: "locale" },
    { name: "timeZone" }
  ],
  plutoactivity: [
    { name: "userId" },
    { name: "activityDate" },
    { name: "lastActiveAt" },
    { name: "daysSinceFirstSeen" },
    { name: "role" },
    { name: "ageBand" },
    { name: "hadSession" },
    { name: "hadQuery" }
  ],
  plutoanalytics: [
    { name: "queryDate", from: "partitionKey" },
    { name: "queryKey", from: "rowKey" },
    { name: "userId" },
    { name: "createdAt" },
    { name: "messageId" },
    { name: "sessionId" },
    { name: "conversationId" },
    { name: "role" },
    { name: "ageBand" },
    { name: "isFirstQuery" },
    { name: "daysSinceFirstSeen" },
    { name: "includeWeb" },
    { name: "questionLength" },
    { name: "historyCount" },
    { name: "status" },
    { name: "durationMs" },
    { name: "timeToFirstTokenMs" },
    { name: "bookHits" },
    { name: "webHits" },
    { name: "noEvidence" },
    { name: "answerChars" },
    { name: "errorSections" },
    { name: "inputTokens" },
    { name: "outputTokens" },
    { name: "deployment" }
  ],
  plutofeedback: [
    { name: "userId" },
    { name: "messageId" },
    { name: "sessionId" },
    { name: "conversationId" },
    { name: "feedback" },
    { name: "reason" },
    { name: "previousFeedback" },
    { name: "changeCount" },
    { name: "includeWeb" },
    { name: "role" },
    { name: "ageBand" },
    { name: "date" },
    { name: "createdAt" },
    { name: "updatedAt" }
  ],
  plutoevents: [
    { name: "eventDate", from: "partitionKey" },
    { name: "eventKey", from: "rowKey" },
    { name: "userId" },
    { name: "sessionId" },
    { name: "eventName" },
    { name: "detail" },
    { name: "includeWeb" },
    { name: "createdAt" }
  ]
};

function csvValue(value) {
  if (value === undefined || value === null) return "";
  const raw = String(value);
  return /[",\n\r]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
}

const dataDir = resolve("..", "analytics", "data");
await mkdir(dataDir, { recursive: true });

const counts = {};

for (const [tableName, columns] of Object.entries(schemas)) {
  const client = TableClient.fromConnectionString(connection, tableName, { allowInsecureConnection });
  const rows = [];
  try {
    for await (const entity of client.listEntities()) rows.push(entity);
  } catch (error) {
    if (error?.statusCode !== 404) throw error;
  }

  const header = columns.map((col) => col.name).join(",");
  const lines = rows.map((row) => columns.map((col) => csvValue(row[col.from ?? col.name])).join(","));
  const csv = `${[header, ...lines].join("\n")}\n`;

  await writeFile(resolve(dataDir, `${tableName}.csv`), csv, "utf8");
  counts[tableName] = rows.length;
}

console.log(JSON.stringify({ exportedRows: counts, dataDir: "analytics/data" }));
