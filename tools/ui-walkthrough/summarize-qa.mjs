import { readFileSync } from "node:fs";
const path = process.argv[2];
if (!path) throw new Error("usage: summarize-qa.mjs <report.json>");
const r = JSON.parse(readFileSync(path, "utf8"));
console.log(`== ${path}`);
console.log(`steps: ${r.steps.length}, step errors: ${r.steps.filter((s) => s.error).length}`);
for (const s of r.steps) console.log(`  - ${s.name}${s.error ? " ERROR: " + s.error : ""}`);
console.log(`consoleErrors=${r.consoleErrors.length} consoleWarnings=${r.consoleWarnings.length} pageErrors=${r.pageErrors.length} failedRequests=${r.failedRequests.length} unmocked=${(r.unmocked ?? []).length}`);
for (const a of r.axe) {
  if (a.error) { console.log(`  axe[${a.label}] ERROR ${a.error}`); continue; }
  const ids = a.violations.map((v) => `${v.id}(${v.impact},${v.nodes})`);
  console.log(`  axe[${a.label}]: ${ids.length ? ids.join(", ") : "none"}`);
}
