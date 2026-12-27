# Medeula Mobile (Capacitor)

Android wrapper (`com.medeula.app`) that bundles the static Next.js web app (`apps/frontend/web/out`) with native Google Sign-In (`@capgo/capacitor-social-login`) and hardware back-button handling (`@capacitor/app`).

## Build an Android APK locally

1. Build the static web app from the repository root with your API URL and Google Web client ID:
   ```bash
   NEXT_PUBLIC_API_BASE_URL=https://your-api.example.com \
   NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-web-client.apps.googleusercontent.com \
   bun run build
   ```
2. Generate the Android project and sync web assets:
   ```bash
   bun run --filter @pluto/mobile android:prepare -- --clean
   ```
3. Build a signed release APK:
   ```bash
   cd apps/frontend/mobile/android
   ANDROID_KEYSTORE_PATH=/path/to/release.p12 \
   ANDROID_KEYSTORE_PASSWORD=your-password \
   ANDROID_KEY_ALIAS=pluto-release \
   ./gradlew assembleRelease --no-daemon
   ```

## Google Sign-In (Android)

Native Google Sign-In uses Android Credential Manager. Google matches the app by:
- Package name: `com.medeula.app`
- Release signing certificate SHA-1 registered as an Android OAuth client in the same Google Cloud project as `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.

## Backend CORS requirement

Capacitor serves the bundled web assets from `https://localhost`. Ensure `https://localhost` is included in the API's `ALLOWED_ORIGINS` setting in production, otherwise API requests from the APK will receive `403`.

## CI / Release builds

- **On a PR:** add the `build-apk` label to automatically build the signed APK, run the Android 15 emulator smoke test, and upload the APK + screenshots as workflow artifacts (does not publish).
- **On `main`:** merging changes under `apps/frontend/**` or `packages/shared/**` automatically builds, smoke-tests, and publishes a GitHub prerelease.
- **Official release:** push a `mobile-v<version>` tag matching `package.json` (or run the `Mobile Android APK` workflow manually with `publish` checked).
