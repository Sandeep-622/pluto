// Frees GitHub Actions storage at the end of a run: removes this run's artifacts whose name starts with the given prefix,
// and on a pull request the artifacts of its earlier runs that this run has made again.
// Run in GitHub Actions: node scripts/clean-artifacts.mjs <prefix>
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Earlier finished runs of the same workflow for the same pull request. */
export function selectEarlierRuns(runs, current, pullRequest) {
  return runs.filter((run) =>
    run.workflow_id === current.workflow_id &&
    run.run_number < current.run_number &&
    run.status === "completed" &&
    run.event === "pull_request" &&
    run.pull_requests.some(({ number }) => number === pullRequest));
}

/** Splits this run's artifacts into the ones to remove now and the names that replace those of earlier runs. */
export function splitArtifacts(artifacts, prefix) {
  const isTemporary = ({ name }) => name.startsWith(prefix);
  return { temporary: artifacts.filter(isTemporary), replaced: new Set(artifacts.filter((item) => !isTemporary(item)).map(({ name }) => name)) };
}

function main() {
  const [prefix] = process.argv.slice(2);
  const { GITHUB_REPOSITORY: repository, GITHUB_RUN_ID: runId, PULL_REQUEST: pullRequest } = process.env;
  if (!prefix || !repository || !runId) throw new Error("This needs a name prefix and the variables of a GitHub Actions run.");
  const api = (path, ...args) => execFileSync("gh", ["api", `repos/${repository}/actions/${path}`, ...args], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const artifactsOf = (id) => JSON.parse(api(`runs/${id}/artifacts?per_page=100`)).artifacts;
  const remove = ({ id, name, size_in_bytes: size }, where) => {
    api(`artifacts/${id}`, "--method", "DELETE");
    console.log(`Removed ${name} (${(size / 1e6).toFixed(1)} MB) ${where}.`);
  };

  const { temporary, replaced } = splitArtifacts(artifactsOf(runId), prefix);
  for (const artifact of temporary) remove(artifact, "from this run");

  if (!pullRequest) return;
  const current = JSON.parse(api(`runs/${runId}`));
  const query = new URLSearchParams({ event: "pull_request", branch: current.head_branch, per_page: "30" });
  const runs = JSON.parse(api(`workflows/${current.workflow_id}/runs?${query}`)).workflow_runs;
  for (const run of selectEarlierRuns(runs, current, Number(pullRequest))) {
    for (const artifact of artifactsOf(run.id)) {
      if (replaced.has(artifact.name) && !artifact.expired) remove(artifact, `from run ${run.run_number}`);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    // Artifacts that stay expire by themselves. On a pull request from a fork the token may not delete anything.
    console.log(`::warning::Some artifacts were not removed. ${error.message}`);
  }
}
