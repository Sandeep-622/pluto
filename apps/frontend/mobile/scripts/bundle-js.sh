#!/usr/bin/env bash
# Builds only the app's JavaScript and the images it uses, with the same commands as the Gradle and Xcode builds.
# Run: APP_VARIANT=demo scripts/bundle-js.sh android|ios <new folder>
set -euo pipefail

platform="$1"
mkdir -p "$2/assets"
out="$(cd "$2" && pwd)"
cd "$(dirname "$0")/.."
case "$(uname -s)" in
  Darwin) hermesc=osx-bin/hermesc ;;
  *) hermesc=linux64-bin/hermesc ;;
esac

export NODE_ENV=production
entry="$(node -e "require('expo/scripts/resolveAppEntry')" "$PWD" "$platform" absolute | tail -n 1)"
bunx expo export:embed --platform "$platform" --dev false --reset-cache --entry-file "$entry" \
  --bundle-output "$out/bundle.js" --assets-dest "$out/assets" --minify false \
  --sourcemap-output "$out/bundle.map"
"$(node -p "path.dirname(require.resolve('hermes-compiler/package.json'))")/hermesc/$hermesc" \
  -w -emit-binary -max-diagnostic-width=80 -O -output-source-map -out "$out/bundle.hbc" "$out/bundle.js"
rm "$out/bundle.js" "$out/bundle.map" "$out/bundle.hbc.map"
