#!/usr/bin/env bash
# Downloads an artifact that another job of this run is still making, so that this job can start a phone meanwhile.
# Run: GH_TOKEN=... scripts/wait-for-artifact.sh <artifact name> <folder>
set -euo pipefail

for _ in $(seq 1 72); do
  if gh run download "$GITHUB_RUN_ID" --repo "$GITHUB_REPOSITORY" --name "$1" --dir "$2" 2> /dev/null; then
    echo "Downloaded $1."
    exit 0
  fi
  sleep 5
done
echo "::error::The artifact $1 did not appear within 6 minutes."
exit 1
