import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findBlockers } from "../scripts/require-passed.mjs";

// The mobile app tests are switched off in deploy-production.yml for now. Add "mobile-tests" here when they are switched on.
const pipelines = ["ci", "apk"];
const passed = { result: "success", outputs: { passed: "true" } };
const allPassed = { ci: passed, apk: passed };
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
    expect(findBlockers({ ci: passed }, pipelines, { confirmed: true })).toEqual(["apk: missing"]);
  });

  it("stays closed when a pipeline counts as successful but skipped its jobs", () => {
    expect(findBlockers({ ...allPassed, apk: { result: "success", outputs: {} } }, pipelines, { confirmed: true })).toEqual(["apk: finished without confirming that its tests passed"]);
  });
});

describe("a job that must be skipped", () => {
  const needs = { android: { result: "success" }, ios: { result: "skipped" } };

  it("blocks when it ran, and blocks as skipped when it is required", () => {
    expect(findBlockers(needs, ["android"], { skipped: ["ios"] })).toEqual([]);
    expect(findBlockers({ ...needs, ios: { result: "failure" } }, ["android"], { skipped: ["ios"] })).toEqual(["ios: failure instead of skipped"]);
    expect(findBlockers(needs, ["android", "ios"])).toEqual(["ios: skipped"]);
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
    expect(run(JSON.stringify(allPassed), "ci").status).toBe(1);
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
    expect(job("gate")).toContain(`    needs: [${pipelines.join(", ")}]\n`);
    expect(job("gate")).toContain(`        run: node scripts/require-passed.mjs --confirmed ${pipelines.join(" ")}\n`);
  });

  it("count the APK as passed only with its build and its smoke test", () => {
    expect(job("passed", "mobile-android-apk.yml")).toContain("run: node scripts/require-passed.mjs plan build-android-apk smoke-test-android-apk");
    expect(job("passed", "ci.yml")).toContain("run: node scripts/require-passed.mjs verify browser performance");
  });

  it("always run every pipeline", () => {
    for (const name of pipelines) expect(job(name)).not.toMatch(/^ {4}if:/m);
    expect(workflow("deploy-production.yml")).not.toMatch(/^\s+paths(-ignore)?:/m);
  });

  it("have one way to production and to a release", () => {
    for (const file of ["ci.yml", "mobile-android-apk.yml", "mobile-tests.yml"]) expect(workflow(file)).not.toMatch(/gh release create|environment:|contents: write|id-token/);
  });

  it("have every journey in the lists of the mobile app tests", () => {
    const journeys = readdirSync(new URL("../apps/frontend/mobile/e2e/journeys", import.meta.url)).map((file) => file.replace(".yaml", "")).sort();
    const workflowJob = (name: string) => job(name, "mobile-tests.yml");
    const listed = (name: string) => [...workflowJob(name).matchAll(/journeys: ([a-z -]+?) *[,}]/g)].flatMap(([, names]) => names.split(" ")).sort();
    expect(listed("android")).toEqual(journeys);
    expect(listed("ios")).toEqual(journeys);
    for (const name of ["android", "ios"]) expect(workflowJob(name)).toMatch(/Accessibility audit/);
    // Only a pull request may leave out the iPhone. Nothing is deployed or released from there.
    expect(workflowJob("ios")).toContain("github.event_name != 'pull_request' &&");
    expect(workflowJob("passed")).toContain("android ${{ github.event_name == 'pull_request' && '--skipped ios' || 'ios' }}");
  });

  it("count a failed native build as failed, although a cached one is skipped", () => {
    for (const [name, native, file] of [["android", "native-android", "mobile-tests.yml"], ["ios", "native-ios", "mobile-tests.yml"], ["build-android-apk", "native", "mobile-android-apk.yml"]]) {
      expect(job(name, file)).toMatch(new RegExp(`if: .*== 'true' \\|\\| needs\\.${native}\\.result == 'success'`));
    }
  });

  it("give the app and web tests no secrets", () => {
    expect(job("ci")).not.toContain("secrets");
    for (const file of ["ci.yml", "mobile-tests.yml"]) expect(workflow(file)).not.toContain("secrets.");
  });
});
