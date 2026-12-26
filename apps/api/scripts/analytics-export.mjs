import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { TableClient } from "@azure/data-tables";
import { ANALYTICS_TABLES } from "./analytics-tables.mjs";

// Exports Azure Table Storage analytics tables to CSV files in apps/analytics/data/
// for Evidence.dev + DuckDB ingestion.
// Usage: bun run --cwd apps/api analytics:export
if (existsSync(".env")) process.loadEnvFile(".env");
const connection = process.env.ANALYTICS_STORAGE_CONNECTION_STRING?.trim() || process.env.AzureWebJobsStorage?.trim();
if (!connection) {
  throw new Error("Set ANALYTICS_STORAGE_CONNECTION_STRING (or AzureWebJobsStorage) in apps/api/.env first.");
}

const allowInsecureConnection = connection.includes("http://") || connection.includes("DefaultEndpointsProtocol=http");
const csvValue = (value) => {
  if (value === undefined || value === null) return "";
  const raw = String(value);
  return /[",\n\r]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
};

const dataDir = resolve("..", "analytics", "data");
await mkdir(dataDir, { recursive: true });

const counts = {};
for (const [tableName, specs] of Object.entries(ANALYTICS_TABLES)) {
  const columns = specs.map((spec) => {
    const [name, from = name] = spec.split("=");
    return { name, from };
  });
  const client = TableClient.fromConnectionString(connection, tableName, { allowInsecureConnection });
  const rows = [];
  try {
    for await (const entity of client.listEntities()) rows.push(entity);
  } catch (error) {
    if (error?.statusCode !== 404) throw error;
  }
  const header = columns.map((col) => col.name).join(",");
  const lines = rows.map((row) => columns.map((col) => csvValue(row[col.from])).join(","));
  await writeFile(resolve(dataDir, `${tableName}.csv`), `${[header, ...lines].join("\n")}\n`, "utf8");
  counts[tableName] = rows.length;
}

console.log(JSON.stringify({ exportedRows: counts, dataDir: "apps/analytics/data" }));
