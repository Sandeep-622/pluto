# Medeula mobile app

The Medeula app for Android and iPhone, built with Expo (React Native). It is styled after the web app at phone width.

| | Medeula | Medeula Demo |
| --- | --- | --- |
| Select with | nothing (default) | `APP_VARIANT=demo` |
| App ID on both platforms | `com.medeula.app` | `com.medeula.app.demo` |
| Link scheme | `medeula` | `medeula-demo` |
| API | `EXPO_PUBLIC_API_BASE_URL` (HTTPS only) | `http://localhost:7071` |
| Web address in group invite links | `EXPO_PUBLIC_WEB_ORIGIN` | `http://localhost:3201` |
| Sign-in | Google | Sample people, no password |
| Android signing | Release key | Debug key |

The two apps install side by side. A `name.demo.ts` file replaces `name.ts` in the demo app only (see `metro.config.js`), so demo code is never part of the real app. `bun run --filter @pluto/mobile export:check` proves it by searching the real app's bundles.

## Setup

Use Node 24 and Bun 1.4.0, then run `bun install` from the repository root. Android builds need the Android SDK (`ANDROID_HOME`) and Java 21. iPhone builds need Xcode and CocoaPods.

For the real app, copy `.env.example` to `.env` and fill in the public values. Its API and web addresses must be HTTPS, or the build stops. The demo app needs no `.env`.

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
adb reverse tcp:7072 tcp:7072
adb shell am start -n com.medeula.app.demo/.MainActivity
```

`adb reverse` lets the emulator or phone reach the demo server on this computer (`bun run demo:api` from the root). Run it again after each restart of the emulator.

### Demo people

Android opens as Demo Doctor and iPhone as Rohan Iyer. Each has their own sample chats, and both are members of "Cardiology study circle" and "Ward round revision", so the two phones can message each other live. The other members are simulated and reply after about three seconds, unless a message mentions the person on the other phone. **Start as a new user** on the sign-in screen opens onboarding with a new person each time.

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

Links use the web's address: `adb shell am start -a android.intent.action.VIEW -d "medeula-demo://chat/<chat id>"`, or `xcrun simctl openurl booted "medeula-demo://chat/<chat id>"`. The demo's chat IDs end in 01 to 12 for Demo Doctor and in 101 to 107 for Rohan Iyer. 03 and 107 have 50 messages.

## Test journeys

`e2e` holds [Maestro](https://maestro.dev) journeys that use the installed demo app like a person would, on Android and iPhone. Use Maestro 2.13 or later, and a release build of the demo app.

```bash
bun run e2e -- --device emulator-5554                                   # every journey on one phone
bun run e2e -- --device emulator-5554 --device <simulator UDID>         # on both, and the two together
bun run e2e -- --device emulator-5554 --times 3 drawer group-chat       # some journeys, three times each
```

Add `--record <folder>` for a video of each journey, and `--retries 1` to run a failed journey once more.

Every journey clears the demo app and gets a new demo server, so the order does not matter. The script starts the server itself, so stop `bun run demo:api` first, or set `DEMO_PORT_OFFSET` to run beside it. On Android the script then connects the ports. An iPhone app has to be built with the other port in `src/demo/demo-variant.demo.ts`.

Results and screenshots are written to `/tmp/medeula-e2e` (`--out` changes it). Set `MAESTRO` if `maestro` is not on your path.

| Folder | Holds |
| --- | --- |
| `e2e/journeys` | One file per journey. Add a new one to the lists in `mobile-tests.yml` too; a unit test checks that |
| `e2e/two-phones` | Demo Doctor on Android and Rohan Iyer on iPhone writing to each other |
| `e2e/shared` | Steps the journeys share: signing in, typing, opening a chat. `people.js` has each person's sample chats |

On the empty chat Maestro is slow, because it waits for the moving background to come to rest.

`offline.yaml` needs a connection that it can cut. An iPhone simulator has no airplane mode, so the demo server goes offline instead: `bun run demo:api --offline-switch` takes `POST /offline` and `POST /online` on port 7073. Both phones would share that switch, so the script runs this journey on one phone at a time.

## Accessibility audit

Two small test apps open the installed demo app from outside and check the sign-in screen, a chat, the drawer, the calculator list, a calculator and the group members. Android uses Google's Accessibility Test Framework, iPhone uses Apple's `performAccessibilityAudit`. Run these from `apps/frontend/mobile`, after `prebuild`:

```bash
./android/gradlew -p accessibility/android assembleDebug
node scripts/accessibility.mjs --device emulator-5554 --tests accessibility/android/build/outputs/apk/debug/medeula-accessibility-debug.apk

(cd accessibility/ios && xcodebuild build-for-testing -project AccessibilityAudit.xcodeproj -scheme AccessibilityAudit \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath build ARCHS=arm64)
node scripts/accessibility.mjs --device <simulator UDID> --tests accessibility/ios/build/Build/Products
```

- **Fails:** a missing label, and text with too little contrast.
- **Only reported:** everything else, such as small touch areas. The app enlarges many of them with `hitSlop`, which these tools do not see.
- **Exceptions:** `accessibility/exceptions.json` names one element each, with a reason.
- **Limit:** Apple's audit does not notice low contrast in React Native text. Both apps use the same colours, so the Android audit, which checks light and dark mode, covers them. The iPhone audit checks labels in light mode.

It clears the demo app, and on iPhone also the simulator's keychain.

## Stress test

`node scripts/stress-test.mjs --device emulator-5554` signs in to the demo app on Android and makes 2,000 random taps and swipes inside it. It fails if the app crashes, freezes, or does not open normally afterwards. It prints a seed, and `--seed <number>` repeats the same taps.

## Google sign-in

**Android** uses two Google APIs:

| When | What runs | What the person sees |
| --- | --- | --- |
| Tapping **Sign in with Google** | Credential Manager, through the local module in `modules/google-credentials` | Google's bottom sheet. If it has no account to offer, Google's full dialog, which can also add one |
| Renewal, from three minutes before the hourly token ends | `signInSilently()` of `@react-native-google-signin/google-signin`, for the same account | Nothing |
| Opening the app after the session ended, when silent renewal fails | Credential Manager with automatic sign-in | Google's sheet for a moment, or a choice if several accounts use Medeula |

Credential Manager cannot renew from a timer: [Google's migration guide](https://developer.android.com/identity/sign-in/legacy-gsi-migration) says that automatic sign-in always shows a sheet for a short time. The silent API was removed from `play-services-auth` 22, so that dependency must stay on version 21 until Google offers another silent way.

- **Android setup:** the Google Cloud project needs an Android OAuth client for `com.medeula.app` with the release certificate's SHA-1. `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is the ID of the existing web client, not the Android one.
- **iPhone:** uses the library for everything. Create an iOS OAuth client for the bundle ID `com.medeula.app`, set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, add the ID to the API's accepted client IDs, and run `prebuild:ios` again. Until then the app starts normally and sign-in says it is not set up. Apple also requires Sign in with Apple for an App Store release that offers Google sign-in.

## Checks on a pull request

Two workflows start by themselves on every pull request. Each ends with links to its videos on the run's summary page. They are built to finish within 10 minutes, as long as nothing native changed.

| Workflow | Does | Videos |
| --- | --- | --- |
| `mobile-android-apk.yml` | Puts together the real Android app, signs it with the release key and runs the smoke test | `android-smoke-test.mp4` |
| `mobile-tests.yml` | Tests the demo app, as below | `android-tests.mp4`, and `ios-tests.mp4` when the iPhone is tested |

| Test | Android | iPhone |
| --- | --- | --- |
| All journeys except `two-phones` | Every time | Before a deployment or release |
| Accessibility audit | Every time, light and dark mode | Before a deployment or release, light mode |
| Stress test | Every time | Not available |

GitHub's Macs need five to ten minutes for one journey, so a pull request only checks that the iPhone app builds. The iPhone tests run on `main`, and nothing is deployed or released unless they pass. To run them before merging, start **Mobile app tests** by hand on your branch. `two-phones` runs only on your computer, because one GitHub runner cannot hold both phones.

- **Retries:** a journey that fails, or an audit that gets stuck, is tried once more. The summary says so when it passed only then. An accessibility finding is never retried.
- **Native code** is built only when it may have changed, which takes about 20 minutes. Otherwise this commit's JavaScript goes into the cached native app. `scripts/native-key.sh` lists what counts as native: packages, app configuration, plugins, modules, images, fonts and the build scripts. To force a new build, raise the number at the top of `scripts/build-native.sh`. The cache never holds the release key or a signed app, and `main` cannot use a build from a pull request.
- **APK:** the signed APK is the artifact `medeula-android-apk`. A pull request from a fork cannot read the signing key, so it gets none.
- **Storage:** the APK, videos and logs of failures are kept for 3 days, and a newer run of the same pull request removes the APK and videos of its earlier runs. Files that one job passes to the next are removed when the run ends, and so are native builds that were replaced. To repeat a failed run, use **Re-run all jobs**: **Re-run failed jobs** would look for those files.

## Release workflow

`.github/workflows/deploy-production.yml` publishes the Android app, and also the website and API. It runs every test first and publishes only if [all of them passed for that commit](../../../README.md#github-actions-deployment).

- **On `main`:** a change under `apps/frontend` or `packages/shared` publishes a GitHub prerelease.
- **Official release:** push a `mobile-v<version>` tag that matches `package.json`.
- **By hand:** run **Deploy production** on `main` with the target `android-release`. Running **Mobile Android APK** by hand only builds and tests an APK.

After a release is out, `scripts/prune-releases.mjs` keeps the newest 3 Android releases and removes the older ones with their APKs. It also removes the tags of automatic builds, but never the tag of an official version. Without `--delete` it only lists what it would remove: `GH_REPO=<owner/name> node scripts/prune-releases.mjs`.

The version code is the time of the run in minutes, so a later build always installs over an earlier one. The number in the release name is the run number of the workflow.

Before the upload it checks the app ID, version code, signing key, processor type, and that the JavaScript has the release settings and no demo code.

The APK is for 64-bit ARM phones (`arm64-v8a`). Old 32-bit phones cannot install it. GitHub's emulator has an x86_64 processor, so the workflow packages the same code a second time for it, checks that only the native libraries differ, and runs `scripts/smoke-test-apk.mjs` there on Android 15, recording the screen with `--record <folder>`. The script goes as far as a phone without a Google account can: the sign-in screen, dark mode, Google's sign-in, and the message after leaving it. You can run it against any emulator that has no account; it reinstalls `com.medeula.app`.

The workflow uses the repository variables `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, the optional `ANDROID_KEY_ALIAS`, and the secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`.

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
| `modules/google-credentials` | Android module for Google's sign-in sheet |
| `src/storage` | `deviceStore` survives sign-out; `userStore` is erased by it. Put anything about the person in `userStore`. Neither is part of a phone backup |
| `src/demo` | The demo app's API address, sample people and test sign-in |
| `e2e` | [Test journeys](#test-journeys) on a phone |
| `tests` | Unit tests, run by `bun run test` from the root. Test files cannot import modules that use `@/` paths or React Native |
