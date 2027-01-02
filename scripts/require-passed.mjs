// Fails unless every job named here succeeded. NEEDS is toJSON(needs) of the GitHub job that runs this.
// Run: NEEDS='{"verify":{"result":"success"}}' node scripts/require-passed.mjs [--confirmed] [--skipped <job>] verify [job ...]
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/**
 * Lists what blocks a release. Anything but "success" blocks: failure, cancelled, skipped, or a job that is not there.
 * With `confirmed`, each job must also have the output passed=true. GitHub can call a reusable workflow successful when
 * the jobs inside it were skipped, and a skipped job sets no output. Jobs in `skipped` must not have run at all.
 */
export function findBlockers(needs, jobs, { confirmed = false, skipped = [] } = {}) {
  const ran = skipped.filter((job) => needs[job]?.result !== "skipped").map((job) => `${job}: ${needs[job]?.result ?? "missing"} instead of skipped`);
  return [...ran, ...jobs.flatMap((job) => {
    const result = needs[job]?.result ?? "missing";
    if (result !== "success") return [`${job}: ${result}`];
    return confirmed && needs[job].outputs?.passed !== "true" ? [`${job}: finished without confirming that its tests passed`] : [];
  })];
}

function main() {
  const { values, positionals: jobs } = parseArgs({ allowPositionals: true, options: { confirmed: { type: "boolean", default: false }, skipped: { type: "string", multiple: true, default: [] } } });
  if (!jobs.length) throw new Error("Name at least one job that must have passed.");
  const needs = JSON.parse(process.env.NEEDS ?? "{}");
  const unnamed = Object.keys(needs).filter((job) => !jobs.includes(job) && !values.skipped.includes(job));
  if (unnamed.length) throw new Error(`This job also needs ${unnamed.join(", ")}. Name every needed job, so that none is left out.`);
  const blockers = findBlockers(needs, jobs, values);
  if (blockers.length) throw new Error(`Not everything passed for this commit. ${blockers.join("; ")}.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "passed=true\n");
  console.log(`Passed: ${jobs.join(", ")}.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
