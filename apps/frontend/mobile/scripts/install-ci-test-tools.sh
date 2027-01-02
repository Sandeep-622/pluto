#!/usr/bin/env bash
# Installs on a GitHub runner what the app tests need: the demo server's packages and a fixed, checked version of Maestro.
# Needs MAESTRO_VERSION, MAESTRO_SHA256 and RUNNER_TEMP.
set -euo pipefail

npm install --global bun@1.4.0
# Without the install scripts, which only fetch the 1.5 GB Functions host. The demo server does not use it.
bun install --frozen-lockfile --ignore-scripts --cwd apps/api

zip="$RUNNER_TEMP/maestro.zip"
curl --fail --silent --show-error --location --retry 3 --output "$zip" \
  "https://github.com/mobile-dev-inc/maestro/releases/download/cli-$MAESTRO_VERSION/maestro.zip"
echo "$MAESTRO_SHA256  $zip" | shasum -a 256 --check
unzip -q "$zip" -d "$RUNNER_TEMP"
rm "$zip"
echo "$RUNNER_TEMP/maestro/bin" >> "$GITHUB_PATH"
