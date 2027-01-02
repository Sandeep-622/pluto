// Frees GitHub Actions storage at the end of a run: removes this run's artifacts whose name starts with the given prefix,
// on a pull request the artifacts of its earlier runs that this run has made again, and native builds nobody needs.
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

/**
 * Native builds (see native-key.sh in the mobile app) that this branch or pull request has replaced, and on main also the
 * ones of closed pull requests. GitHub lets a branch use only its own caches and those of main.
 */
export function selectOldCaches(caches, { ref, key, openPullRequests }) {
  return caches.filter((cache) => {
    if (!cache.key.startsWith("native-")) return false;
    if (cache.ref === ref) return !cache.key.endsWith(`-${key}`);
    const [, number] = /^refs\/pull\/(\d+)\/merge$/.exec(cache.ref) ?? [];
    return ref === "refs/heads/main" && number !== undefined && !openPullRequests.includes(Number(number));
  });
}

function main() {
  const [prefix] = process.argv.slice(2);
  const { GITHUB_REPOSITORY: repository, GITHUB_REF: ref, NATIVE_KEY: key, GITHUB_RUN_ID: runId, PULL_REQUEST: pullRequest } = process.env;
  if (!prefix || !repository || !runId) throw new Error("This needs a name prefix and the variables of a GitHub Actions run.");
  const gh = (path, ...args) => execFileSync("gh", ["api", `repos/${repository}/${path}`, ...args], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const api = (path, ...args) => gh(`actions/${path}`, ...args);
  const artifactsOf = (id) => JSON.parse(api(`runs/${id}/artifacts?per_page=100`)).artifacts;
  const remove = ({ id, name, size_in_bytes: size }, where) => {
    api(`artifacts/${id}`, "--method", "DELETE");
    console.log(`Removed ${name} (${(size / 1e6).toFixed(1)} MB) ${where}.`);
  };

  const { temporary, replaced } = splitArtifacts(artifactsOf(runId), prefix);
  for (const artifact of temporary) remove(artifact, "from this run");

  // Without a key this run does not know which native builds are current.
  if (key) {
    const caches = JSON.parse(api("caches?key=native-&per_page=100")).actions_caches;
    const openPullRequests = JSON.parse(gh("pulls?state=open&per_page=100")).map(({ number }) => number);
    for (const cache of selectOldCaches(caches, { ref, key, openPullRequests })) {
      api(`caches/${cache.id}`, "--method", "DELETE");
      console.log(`Removed the native build ${cache.key} of ${cache.ref} (${(cache.size_in_bytes / 1e6).toFixed(1)} MB).`);
    }
  }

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
