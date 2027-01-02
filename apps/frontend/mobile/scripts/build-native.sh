#!/usr/bin/env bash
# Builds an app without its JavaScript, which repack-android.mjs and repack-ios.sh add afterwards. CI caches the result
# under the key from native-key.sh, because most changes touch only JavaScript. It never sees the release key: the
# production app gets a throwaway signature here and the real one when it is repacked.
# Run: scripts/build-native.sh android-demo|android-release <x86_64|arm64-v8a> <new folder>
#      scripts/build-native.sh ios-demo <new folder>
# Changing this number forces a new build everywhere: 1
set -euo pipefail

name="$1"
out="${!#}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
cd "$(dirname "$0")/.."
export NODE_ENV=production
if [[ "$name" == *-demo ]]; then export APP_VARIANT=demo; fi

# The JavaScript of this build is thrown away. These values only let it finish.
export EXPO_PUBLIC_API_BASE_URL=https://api.example.com EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=native.apps.googleusercontent.com

if [[ "$name" == android-* ]]; then
  abi="$2"
  bunx expo prebuild --platform android --clean --no-install
  if [ "$name" = android-release ]; then
    export ANDROID_KEYSTORE_PATH="$PWD/android/throwaway.p12" ANDROID_KEYSTORE_PASSWORD=throwaway ANDROID_KEY_ALIAS=throwaway
    keytool -genkeypair -storetype PKCS12 -keystore "$ANDROID_KEYSTORE_PATH" -storepass throwaway -alias throwaway \
      -keyalg RSA -keysize 2048 -validity 1 -dname CN=throwaway
  fi
  (cd android && ./gradlew assembleRelease --no-daemon "-PreactNativeArchitectures=$abi" -PreactNativeDevServerIp=localhost)
  cp android/app/build/outputs/apk/release/app-release.apk "$out/app.apk"
  zip -q -d "$out/app.apk" assets/index.android.bundle
  # Images that the JavaScript uses are compiled into the app. Repacking checks that it still uses the same ones.
  (cd android/app/build/generated/res/react/release && find . -type f -exec shasum -a 256 {} + | sort -k 2) > "$out/images.txt"
  if [ "$name" = android-demo ]; then
    ./android/gradlew -p accessibility/android assembleDebug --no-daemon
    cp accessibility/android/build/outputs/apk/debug/medeula-accessibility-debug.apk "$out/audit.apk"
  fi
else
  # Expo SDK 58 needs Xcode 26.4 or later.
  if [ -d /Applications/Xcode_26.6.app ]; then export DEVELOPER_DIR=/Applications/Xcode_26.6.app/Contents/Developer; fi
  bunx expo prebuild --platform ios --clean --no-install
  (cd ios && pod install)
  xcodebuild -workspace ios/MedeulaDemo.xcworkspace -scheme MedeulaDemo -configuration Release -sdk iphonesimulator \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath ios/build -quiet ARCHS=arm64 build
  xcodebuild build-for-testing -project accessibility/ios/AccessibilityAudit.xcodeproj -scheme AccessibilityAudit \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath accessibility/ios/build -quiet ARCHS=arm64
  cp -R ios/build/Build/Products/Release-iphonesimulator/MedeulaDemo.app "$out/"
  rm -rf "$out/MedeulaDemo.app/main.jsbundle" "$out/MedeulaDemo.app/assets"
  cp -R accessibility/ios/build/Build/Products "$out/audit"
fi
