#!/usr/bin/env bash
# Uploads files to the pr-assets branch under pr-<N>/ and prints the raw URLs to embed in a PR description.
# Works in a temporary worktree and pushes a fast-forward commit (never force-pushes).
# Usage: publish-assets.sh <pr-number> <file> [file...]
set -euo pipefail

PR="${1:?usage: publish-assets.sh <pr-number> <file> [file...]}"
shift
[ "$#" -gt 0 ] || { echo "error: no files given" >&2; exit 1; }
for f in "$@"; do [ -f "$f" ] || { echo "error: missing file $f" >&2; exit 1; }; done

REPO_ROOT="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
REMOTE_URL="$(git -C "$REPO_ROOT" remote get-url origin)"
SLUG="$(printf '%s' "$REMOTE_URL" | sed -E 's#^(git@github\.com:|https://github\.com/)##; s#\.git$##')"

git -C "$REPO_ROOT" fetch --quiet origin pr-assets
WORK_PARENT="$(mktemp -d)"
TMP="$WORK_PARENT/pr-assets"
cleanup() {
  git -C "$REPO_ROOT" worktree remove --force "$TMP" >/dev/null 2>&1 || true
  rm -rf "$WORK_PARENT"
}
trap cleanup EXIT

git -C "$REPO_ROOT" worktree add --quiet --detach "$TMP" origin/pr-assets
mkdir -p "$TMP/pr-$PR"
for f in "$@"; do cp "$f" "$TMP/pr-$PR/$(basename "$f")"; done
git -C "$TMP" add "pr-$PR"
if git -C "$TMP" diff --cached --quiet; then
  echo "pr-assets already has these exact files" >&2
else
  git -C "$TMP" commit --quiet -m "Add PR #$PR assets: $(printf '%s ' "$@" | xargs -n1 basename | tr '\n' ' ' | sed 's/ $//')"
  git -C "$TMP" push --quiet origin HEAD:refs/heads/pr-assets
  echo "pushed pr-assets $(git -C "$TMP" rev-parse --short HEAD)" >&2
fi
for f in "$@"; do
  echo "https://github.com/$SLUG/raw/pr-assets/pr-$PR/$(basename "$f")"
done
