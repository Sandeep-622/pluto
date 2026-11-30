import { existsSync } from "node:fs";
import { TableServiceClient } from "@azure/data-tables";

// Pre-creates all six analytics tables so Power BI does not hit 404 on unused tables.
// Usage: npm --prefix api run analytics:init
if (existsSync(".env")) process.loadEnvFile(".env");
const connection = process.env.ANALYTICS_STORAGE_CONNECTION_STRING?.trim() || process.env.AzureWebJobsStorage?.trim();
if (!connection) {
  throw new Error("Set ANALYTICS_STORAGE_CONNECTION_STRING (or AzureWebJobsStorage) in api/.env first.");
}

const tables = ["plutousers", "plutosessions", "plutoactivity", "plutoanalytics", "plutofeedback", "plutoevents"];
const allowInsecureConnection = connection.includes("http://") || connection.includes("DefaultEndpointsProtocol=http");
const service = TableServiceClient.fromConnectionString(connection, { allowInsecureConnection });

const present = new Set();
for await (const table of service.listTables()) {
  if (table.name) present.add(table.name.toLowerCase());
}

const created = [];
const existing = [];

for (const name of tables) {
  if (present.has(name.toLowerCase())) {
    existing.push(name);
    continue;
  }
  await service.createTable(name);
  created.push(name);
}

console.log(JSON.stringify({ tables: tables.length, created, existing }));
