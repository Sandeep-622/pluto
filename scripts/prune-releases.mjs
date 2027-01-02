// Keeps the newest 3 Android releases and removes the older ones. Only lists them unless --delete is given.
// Run: GH_REPO=owner/name node scripts/prune-releases.mjs [--published <tag>] [--delete]
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const keep = 3;

// The publish job names an automatic build "Medeula Android 0.1.0 (build 22)" and tags it mobile-v0.1.0-22. A tag that a
// person pushed has its whole version in the name, so the two never match and the tag is kept.
function hasAutomaticTag({ tag_name: tag, name }) {
  const [, version, build] = /^mobile-v(.+)-(\d+)$/.exec(tag) ?? [];
  return build !== undefined && name === `Medeula Android ${version} (build ${build})`;
}

/**
 * Chooses from the list of GitHub's releases API. Drafts are left alone: a release is a draft while its APK uploads.
 * `published_at` is when the release was made; `created_at` is the date of its commit.
 */
export function selectOldReleases(releases, published) {
  const newestFirst = releases
    .filter(({ tag_name: tag, draft }) => tag.startsWith("mobile-v") && !draft)
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
  if (published && !newestFirst.slice(0, keep).some(({ tag_name: tag }) => tag === published)) {
    throw new Error(`${published} is not among the newest ${keep} releases, so nothing is removed.`);
  }
  return newestFirst.slice(keep).map((release) => ({ tag: release.tag_name, deleteTag: hasAutomaticTag(release) }));
}

function main() {
  const { values } = parseArgs({ options: { published: { type: "string" }, delete: { type: "boolean", default: false } } });
  const gh = (...args) => execFileSync("gh", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const releases = JSON.parse(gh("api", "--paginate", "--slurp", `repos/${process.env.GH_REPO}/releases?per_page=100`)).flat();
  const old = selectOldReleases(releases, values.published);
  if (!old.length) console.log(`There are no more than ${keep} Android releases. Nothing to remove.`);
  for (const { tag, deleteTag } of old) {
    console.log(`${values.delete ? "Removing" : "Would remove"} the release ${tag} and ${deleteTag ? "its tag" : "keep its tag"}.`);
    if (values.delete) gh("release", "delete", tag, "--yes", ...(deleteTag ? ["--cleanup-tag"] : []));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    // The new release is already out, so a cleanup problem must not turn its run red. The next release tries again.
    console.log(`::warning::Old releases were not removed. ${error.message}`);
  }
}
