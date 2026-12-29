# Medeula mobile app

The Medeula app for Android and iPhone, built with Expo (React Native). It is styled after the web app at phone width.

| | Medeula | Medeula Demo |
| --- | --- | --- |
| Select with | nothing (default) | `APP_VARIANT=demo` |
| App ID on both platforms | `com.medeula.app` | `com.medeula.app.demo` |
| Link scheme | `medeula` | `medeula-demo` |
| API | `EXPO_PUBLIC_API_BASE_URL` (HTTPS only) | `http://localhost:7071` |
| Sign-in | Google | A local test account, no password |
| Android signing | Release key | Debug key |

The two apps install side by side. A `name.demo.ts` file replaces `name.ts` in the demo app only (see `metro.config.js`), so demo code is never part of the real app. `bun run --filter @pluto/mobile export:check` proves it by searching the real app's bundles.

## Setup

Use Node 24 and Bun 1.4.0, then run `bun install` from the repository root. Android builds need the Android SDK (`ANDROID_HOME`) and Java 21. iPhone builds need Xcode and CocoaPods.

For the real app, copy `.env.example` to `.env` and fill in the public values. The demo app needs no `.env`.

Google sign-in is a native module, so Expo Go cannot run this app.

## Build and run

Run these from `apps/frontend/mobile`. The `android` and `ios` folders are generated and belong to one variant at a time. Run `prebuild` again when you switch; Gradle stops if the folder and `APP_VARIANT` do not match.

### Android demo

```bash
APP_VARIANT=demo bun run prebuild:android
cd android
APP_VARIANT=demo NODE_ENV=production ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
adb install -r app/build/outputs/apk/release/app-release.apk
adb reverse tcp:7071 tcp:7071
adb shell am start -n com.medeula.app.demo/.MainActivity
```

`adb reverse` lets the emulator or phone reach the demo server on this computer. Run it again after each restart of the emulator.

### Android real app

```bash
ANDROID_VERSION_CODE=<higher than the installed build> bun run prebuild:android
cd android
ANDROID_KEYSTORE_PATH=/path/to/release.p12 ANDROID_KEYSTORE_PASSWORD=... ANDROID_KEY_ALIAS=pluto-release \
  NODE_ENV=production ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Android installs an update only when it is signed with the same key and its version code is not lower.

### iPhone simulator demo

```bash
APP_VARIANT=demo bun run prebuild:ios
cd ios && pod install
xcodebuild -workspace MedeulaDemo.xcworkspace -scheme MedeulaDemo -configuration Release \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath build ARCHS=arm64 build
xcrun simctl install booted build/Build/Products/Release-iphonesimulator/MedeulaDemo.app
xcrun simctl launch booted com.medeula.app.demo
```

### Live reload

Start Metro with the same variant as the installed debug build: `APP_VARIANT=demo bun run start`. On iPhone only the demo app allows the plain HTTP connection to Metro.

### Open a chat from a link

Links use the web's address: `adb shell am start -a android.intent.action.VIEW -d "medeula-demo://chat/<chat id>"`, or `xcrun simctl openurl booted "medeula-demo://chat/<chat id>"`. The demo's chat IDs end in 01 to 12, and 03 has 50 messages.

## Google sign-in

- **Android:** the Google Cloud project needs an Android OAuth client for `com.medeula.app` with the release certificate's SHA-1. `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is the ID of the existing web client, not the Android one.
- **iPhone:** create an iOS OAuth client for the bundle ID `com.medeula.app`, set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, add the ID to the API's accepted client IDs, and run `prebuild:ios` again. Until then the app starts normally and sign-in says it is not set up. Apple also requires Sign in with Apple for an App Store release that offers Google sign-in.

## Source folders

| Folder | Holds |
| --- | --- |
| `src/app` | Routes only: `sign-in`, `onboarding` and `index` (chat). `_layout.tsx` picks one from the session and profile |
| `src/theme` | Colours, shadows, fonts, spacing, and the light, dark or system preference |
| `src/ui` | Base components and overlays. Import from `@/ui` |
| `src/chat` | Chat screen, top bar, composer and message list. `slots.ts` is where calculators, documents, groups and the drawer plug in |
| `src/conversations` | The store for chats, unsent text and the copy saved on the phone. Its API is described at the top of `index.ts` |
| `src/answer` | Medeula's answer: Markdown, citations, images and feedback. Direct chats, groups and documents share it |
| `src/api` | Points the shared API modules at the server and reports rejected sessions |
| `src/drawer` | Side drawer and account menu |
| `src/tools`, `src/documents`, `src/groups` | Calculators, document upload and study groups |
| `src/session`, `src/auth`, `src/profile` | Session storage and renewal, sign-in, and the profile check |
| `src/storage` | `deviceStore` survives sign-out; `userStore` is erased by it. Put anything about the person in `userStore` |
| `src/demo` | The demo app's API address and test sign-in |
| `tests` | Unit tests, run by `bun run test` from the root. Test files cannot import modules that use `@/` paths or React Native |
