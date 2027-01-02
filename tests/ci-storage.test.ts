import { describe, expect, it } from "vitest";
import { selectEarlierRuns, selectOldCaches, splitArtifacts } from "../scripts/clean-artifacts.mjs";
import { selectOldReleases } from "../scripts/prune-releases.mjs";

const automatic = (build: number, published: string, more = {}) =>
  ({ tag_name: `mobile-v0.1.0-${build}`, name: `Medeula Android 0.1.0 (build ${build})`, draft: false, published_at: published, ...more });
const official = (version: string, build: number, published: string) =>
  ({ tag_name: `mobile-v${version}`, name: `Medeula Android ${version} (build ${build})`, draft: false, published_at: published });

describe("old releases", () => {
  const four = [automatic(10, "2026-12-27T08:41:23Z"), automatic(20, "2026-12-31T13:12:26Z"), automatic(13, "2026-12-27T20:48:37Z"), automatic(17, "2026-12-30T18:09:09Z")];

  it("are all but the newest 3", () => {
    expect(selectOldReleases(four)).toEqual([{ tag: "mobile-v0.1.0-10", deleteTag: true }]);
    expect(selectOldReleases(four.slice(1))).toEqual([]);
  });

  it("are counted together with the new one", () => {
    expect(selectOldReleases([automatic(56, "2027-01-03T00:00:00Z"), ...four], "mobile-v0.1.0-56").map(({ tag }) => tag)).toEqual(["mobile-v0.1.0-13", "mobile-v0.1.0-10"]);
  });

  it("stay when the new release is not in the list or not among the newest", () => {
    expect(() => selectOldReleases(four, "mobile-v0.1.0-56")).toThrow("nothing is removed");
    expect(() => selectOldReleases(four, "mobile-v0.1.0-10")).toThrow("nothing is removed");
  });

  it("keep the tag of an official version", () => {
    const releases = [official("0.1.0", 3, "2026-01-01T00:00:00Z"), official("0.2.0-1", 4, "2026-01-02T00:00:00Z"), ...four.slice(1)];
    expect(selectOldReleases(releases)).toEqual([{ tag: "mobile-v0.2.0-1", deleteTag: false }, { tag: "mobile-v0.1.0", deleteTag: false }]);
  });

  it("never include other releases or one that is still being made", () => {
    const other = { tag_name: "web-v1", name: "Web", draft: false, published_at: "2020-01-01T00:00:00Z" };
    expect(selectOldReleases([other, automatic(1, "2020-01-01T00:00:00Z", { draft: true, published_at: null }), ...four.slice(1)])).toEqual([]);
  });
});

describe("artifacts that are no longer needed", () => {
  const run = (number: number, more = {}) => ({ id: number, workflow_id: 1, run_number: number, status: "completed", event: "pull_request", pull_requests: [{ number: 7 }], ...more });

  it("come only from earlier finished runs of the same workflow and pull request", () => {
    const runs = [
      run(5), run(4), run(3, { status: "in_progress" }), run(2, { pull_requests: [{ number: 8 }] }), run(1, { workflow_id: 2 }),
      run(6), run(3, { event: "push", pull_requests: [] }), run(2, { pull_requests: [] })
    ];
    expect(selectEarlierRuns(runs, run(5), 7).map(({ id }) => id)).toEqual([4]);
  });

  it("are this run's temporary ones, and elsewhere only what this run made again", () => {
    const { temporary, replaced } = splitArtifacts([{ name: "tmp-apk-emulator" }, { name: "tmp-tests-ios-builds" }, { name: "medeula-android-apk" }], "tmp-apk-");
    expect(temporary).toEqual([{ name: "tmp-apk-emulator" }]);
    expect(replaced.has("medeula-android-apk")).toBe(true);
    expect(replaced.has("android-smoke-test.mp4")).toBe(false);
  });
});

describe("old native builds", () => {
  const cache = (key: string, ref: string) => ({ key, ref });
  const main = [cache("native-ios-demo-new", "refs/heads/main"), cache("native-ios-demo-old", "refs/heads/main"), cache("node-cache-Linux", "refs/heads/main")];
  const pulls = [cache("native-ios-demo-old", "refs/pull/7/merge"), cache("native-ios-demo-new", "refs/pull/7/merge"), cache("native-ios-demo-new", "refs/pull/8/merge")];

  it("on a pull request are only its own replaced ones", () => {
    expect(selectOldCaches([...main, ...pulls], { ref: "refs/pull/7/merge", key: "new", openPullRequests: [7, 8] })).toEqual([pulls[0]]);
  });

  it("on main are its replaced ones and those of closed pull requests", () => {
    expect(selectOldCaches([...main, ...pulls], { ref: "refs/heads/main", key: "new", openPullRequests: [7] })).toEqual([main[1], pulls[2]]);
  });
});
