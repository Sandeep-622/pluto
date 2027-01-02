#!/usr/bin/env bash
# Puts this commit's JavaScript into the simulator app from build-native.sh.
# Run: scripts/repack-ios.sh <folder from build-native.sh> <folder from bundle-js.sh>
set -euo pipefail

app="$1/MedeulaDemo.app"
cp "$2/bundle.hbc" "$app/main.jsbundle"
cp -R "$2/assets/assets" "$app/"
codesign --force --sign - --preserve-metadata=entitlements "$app"
