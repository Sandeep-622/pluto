#!/usr/bin/env bash
# Prints a key for the native part of the apps. It changes whenever anything that a native build uses may have changed:
# packages, the app's configuration, plugins, native modules, images and fonts, the accessibility test apps, the build
# itself, and every line of app code that names an asset file, because Android compiles those into the app.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

mobile=apps/frontend/mobile
{
  git ls-files --stage -- bun.lock package.json patches "$mobile/package.json" "$mobile/app.config.ts" "$mobile/metro.config.js" \
    "$mobile/assets" "$mobile/modules" "$mobile/plugins" "$mobile/accessibility/android" "$mobile/accessibility/ios" \
    "$mobile/scripts/build-native.sh" "$mobile/scripts/bundle-js.sh"
  git grep -hE '\.(png|jpe?g|gif|webp|svg|ttf|otf|json|html|mp3|mp4)["'"'"'`]' -- "$mobile/src" packages/shared/src || true
} | git hash-object --stdin | cut -c 1-16
