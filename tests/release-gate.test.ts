import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findBlockers } from "../scripts/require-passed.mjs";

const pipelines = ["ci", "apk", "mobile-tests"];
const passed = { result: "success", outputs: { passed: "true" } };
const allPassed = { ci: passed, apk: passed, "mobile-tests": passed };
const workflow = (name: string) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), "utf8");

// The text of one job in a workflow file.
function job(name: string, file = "deploy-production.yml") {
  const text = workflow(file).split(/^jobs:$/m)[1];
  const found = new RegExp(`^  ${name}:\\n((?:(?:    .*)?\\n)+)`, "m").exec(text)?.[1];
  if (!found) throw new Error(`There is no job ${name} in ${file}.`);
  return found;
}

describe("the release gate", () => {
  it("opens when every pipeline passed", () => {
    expect(findBlockers(allPassed, pipelines, { confirmed: true })).toEqual([]);
  });

  it.each(pipelines.flatMap((name) => ["failure", "cancelled", "skipped"].map((result) => [name, result])))("stays closed when %s ends as %s", (name, result) => {
    expect(findBlockers({ ...allPassed, [name]: { result, outputs: {} } }, pipelines, { confirmed: true })).toEqual([`${name}: ${result}`]);
  });

  it("stays closed when a pipeline is missing", () => {
    expect(findBlockers({ ci: passed, apk: passed }, pipelines, { confirmed: true })).toEqual(["mobile-tests: missing"]);
  });

  it("stays closed when a pipeline counts as successful but skipped its jobs", () => {
    expect(findBlockers({ ...allPassed, apk: { result: "success", outputs: {} } }, pipelines, { confirmed: true })).toEqual(["apk: finished without confirming that its tests passed"]);
  });
});

describe("the command", () => {
  const run = (needs: string | undefined, ...args: string[]) =>
    spawnSync(process.execPath, ["scripts/require-passed.mjs", ...args], { encoding: "utf8", env: { PATH: process.env.PATH, ...(needs === undefined ? {} : { NEEDS: needs }) } });

  it("succeeds only when everything passed", () => {
    expect(run(JSON.stringify(allPassed), "--confirmed", ...pipelines).status).toBe(0);
    const failed = run(JSON.stringify({ ...allPassed, ci: { result: "failure" } }), "--confirmed", ...pipelines);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain("ci: failure");
  });

  it("fails without results, without job names and when a needed job is not named", () => {
    expect(run(undefined, ...pipelines).status).toBe(1);
    expect(run("not json", ...pipelines).status).toBe(1);
    expect(run("{}").status).toBe(1);
    expect(run(JSON.stringify(allPassed), "ci", "apk").status).toBe(1);
  });
});

describe("the workflows", () => {
  it("deploy and release only after the gate", () => {
    for (const name of ["deploy", "publish-release"]) {
      expect(job(name)).toMatch(/needs: \[gate, /);
      expect(job(name)).toContain("needs.gate.outputs.passed == 'true' &&");
      // These would let a job run although one that it needs did not pass.
      expect(job(name)).not.toMatch(/always\(\)|cancelled\(\)|failure\(\)|continue-on-error/);
    }
    expect(job("gate")).toContain("needs: [ci, apk, mobile-tests]");
    expect(job("gate")).toContain("run: node scripts/require-passed.mjs --confirmed ci apk mobile-tests");
  });

  it("always run every pipeline", () => {
    for (const name of pipelines) expect(job(name)).not.toMatch(/^ {4}if:/m);
    expect(workflow("deploy-production.yml")).not.toMatch(/^\s+paths(-ignore)?:/m);
  });

  it("have one way to production and to a release", () => {
    for (const file of ["ci.yml", "mobile-android-apk.yml", "mobile-tests.yml"]) expect(workflow(file)).not.toMatch(/gh release create|environment:|contents: write|id-token/);
  });

  it("run every journey on both phones before a release", () => {
    const journeys = readdirSync(new URL("../apps/frontend/mobile/e2e/journeys", import.meta.url)).map((file) => file.replace(".yaml", "")).sort();
    const workflowJob = (name: string) => job(name, "mobile-tests.yml");
    const listed = (text: string) => [...text.matchAll(/"?journeys"?: "?([a-z][a-z -]*?)"? *[,}]/g)].flatMap(([, names]) => names.split(" ")).sort();
    expect(listed(workflowJob("android"))).toEqual(journeys);
    // The iPhone has a short list for pull requests and, after "||", the whole one for everything else.
    const [pullRequest, otherwise] = workflowJob("ios").split("' || '");
    expect(pullRequest).toContain("github.event_name == 'pull_request' &&");
    expect(listed(pullRequest)).toEqual(["group-join"]);
    expect(listed(otherwise)).toEqual(journeys);
    for (const list of [pullRequest, otherwise]) expect(list).toContain('"audit": true');
  });

  it("count a failed native build as failed, although a cached one is skipped", () => {
    for (const [name, native, file] of [["android", "native-android", "mobile-tests.yml"], ["ios", "native-ios", "mobile-tests.yml"], ["build-android-apk", "native", "mobile-android-apk.yml"]]) {
      expect(job(name, file)).toMatch(new RegExp(`if: .*== 'true' \\|\\| needs\\.${native}\\.result == 'success'`));
    }
  });

  it("give the app and web tests no secrets", () => {
    for (const name of ["ci", "mobile-tests"]) expect(job(name)).not.toContain("secrets");
    for (const file of ["ci.yml", "mobile-tests.yml"]) expect(workflow(file)).not.toContain("secrets.");
  });
});
