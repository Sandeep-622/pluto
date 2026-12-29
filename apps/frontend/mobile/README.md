# Medeula mobile app

The Medeula app, built with Expo (React Native). Android package name: `com.medeula.app`. Android is the only release target for now. iOS comes later (see [iOS later](#ios-later)).

## Local setup

1. Use Node 24 (see `.nvmrc`) and Bun 1.4.0, then run `bun install` from the repository root.
2. Copy `apps/frontend/mobile/.env.example` to `apps/frontend/mobile/.env` and fill in the two public values. When you test on a phone, point `EXPO_PUBLIC_API_BASE_URL` at the deployed API, because a phone cannot reach `localhost` on your laptop.
3. From the repository root, start Metro:

   ```bash
   bun run mobile:start
   ```

Google sign-in uses a native module, so Expo Go cannot run it. To test sign-in on a device, install a development build (`bunx expo run:android` from `apps/frontend/mobile`, which needs the Android SDK) or install a release APK.

## Build and share the APK

1. In GitHub, open **Actions**, choose **Mobile Android APK**, and select **Run workflow**.
2. Leave **publish** unchecked (the default) to build and sign the APK and keep it as a workflow artifact for 14 days. This checks the build without creating a public release. Check **publish** to also create a prerelease under **Releases**, tagged `mobile-v<version>-<run number>`. Before uploading anything, the workflow confirms that the APK is signed with the release key. The `versionCode` is the run number. Locally it is 1 unless `ANDROID_VERSION_CODE` is set.
3. Send testers the Releases page. The repository is public, so testers do not need a GitHub account. On an Android phone, open the APK and allow installs from the app that opened it (browser or Files).

Android installs an update over an earlier build only when both are signed with the same key. Do not switch keystores without uninstalling the app first.

## First-time Google setup

1. In the Google Cloud project that owns the web client, create an OAuth client ID of type **Android**.
2. Set the package name to `com.medeula.app` and the SHA-1 to the release keystore's certificate SHA-1. Print it with OpenSSL, which works without Java:

   ```bash
   openssl pkcs12 -in release.p12 -clcerts -nokeys -passin file:keystore-password.txt | openssl x509 -noout -fingerprint -sha1
   ```

3. If you sign in from development builds, also register the SHA-1 of your debug keystore.
4. Leave the existing web client unchanged. Its ID is the `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` value.

## Secrets and variables

Set these under **Settings > Secrets and variables > Actions**. Only names are listed here.

| Name | Kind | Used for |
| --- | --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Secret | Base64 of the PKCS12 release keystore |
| `ANDROID_KEYSTORE_PASSWORD` | Secret | Keystore password. PKCS12 uses it for the key too |
| `ANDROID_KEY_ALIAS` | Variable | Key alias in the keystore. Defaults to `pluto-release` |
| `NEXT_PUBLIC_API_BASE_URL` | Variable | Becomes `EXPO_PUBLIC_API_BASE_URL` in the APK |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Variable | Becomes `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in the APK |

`GITHUB_TOKEN` is provided automatically. The workflow stops before building if a required value is missing.

## iOS later

- iOS needs an Apple Developer account. Distribute test builds through TestFlight.
- Add an iOS OAuth client in Google Cloud for the bundle ID `com.medeula.pluto`.
- Apple requires Sign in with Apple when an app offers other third-party sign-in, such as Google. Add it before any iOS release.

## Troubleshooting

- **Google sign-in fails with error 10:** the Android OAuth client's package name or SHA-1 does not match the keystore that signed the APK.
- **Workflow fails with "did not open":** check `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS`.
- **Install is blocked:** allow installs from the app that opened the APK in Android settings.
- **Update will not install:** the new build is signed with a different key. Uninstall the old build, then install again.
