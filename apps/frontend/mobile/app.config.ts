import type { ExpoConfig } from "expo/config";
import { version } from "./package.json";
import { httpsAddress } from "./src/https-address.ts";

const variant = process.env.APP_VARIANT || "production";
if (variant !== "production" && variant !== "demo") {
  throw new Error(`APP_VARIANT must be "demo" or unset, got "${variant}".`);
}
const isDemo = variant === "demo";
if (!isDemo) {
  // Checked here as well as in src/config.ts, so the build stops instead of the finished app.
  httpsAddress("EXPO_PUBLIC_API_BASE_URL", process.env.EXPO_PUBLIC_API_BASE_URL);
  httpsAddress("EXPO_PUBLIC_WEB_ORIGIN", process.env.EXPO_PUBLIC_WEB_ORIGIN);
}

const identity = isDemo
  ? { name: "Medeula Demo", id: "com.medeula.app.demo", scheme: "medeula-demo", iconColor: "#2F6BFF" }
  : { name: "Medeula", id: "com.medeula.app", scheme: "medeula", iconColor: "#FFFFFF" };
const icons = isDemo ? "./assets/images/demo" : "./assets/images";

// The iPhone Google client ID is optional: without it the app still builds, and sign-in explains what is missing.
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
const googleSignIn: NonNullable<ExpoConfig["plugins"]> = iosClientId
  ? [["@react-native-google-signin/google-signin", { iosUrlScheme: iosClientId.split(".").reverse().join(".") }]]
  : [];

const expo: ExpoConfig = {
  name: identity.name,
  slug: "medeula",
  version,
  orientation: "portrait",
  icon: `${icons}/icon.png`,
  scheme: identity.scheme,
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: identity.id,
    supportsTablet: false,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: isDemo }
    }
  },
  android: {
    package: identity.id,
    // Must increase on every Android release. CI sets it to the workflow run number.
    versionCode: Number(process.env.ANDROID_VERSION_CODE ?? 1),
    // Backups would copy the stored session and chats off the phone.
    allowBackup: false,
    adaptiveIcon: {
      backgroundColor: identity.iconColor,
      foregroundImage: `${icons}/android-icon-foreground.png`,
      monochromeImage: "./assets/images/android-icon-monochrome.png"
    },
    blockedPermissions: ["android.permission.RECORD_AUDIO", "android.permission.SYSTEM_ALERT_WINDOW"],
    predictiveBackGestureEnabled: false
  },
  plugins: [
    ["expo-router", { sitemap: false }],
    [
      "expo-splash-screen",
      {
        backgroundColor: "#FFFFFF",
        image: "./assets/images/splash-icon.png",
        imageWidth: 96,
        dark: { backgroundColor: "#0B0D12", image: "./assets/images/splash-icon-dark.png" }
      }
    ],
    [
      "expo-font",
      {
        fonts: [
          "Geist-Light",
          "Geist-LightItalic",
          "Geist-Regular",
          "Geist-Italic",
          "Geist-Medium",
          "Geist-SemiBold",
          "Geist-SemiBoldItalic",
          "Geist-Bold",
          "GeistMono-Regular",
          "GeistMono-Medium",
          "GeistMono-SemiBold"
        ].map((name) => `./assets/fonts/${name}.ttf`)
      }
    ],
    [
      "expo-image-picker",
      {
        photosPermission: "Medeula uses the photo you choose to answer your question about it.",
        cameraPermission: "Medeula uses the camera to photograph a page or report for your question.",
        microphonePermission: false
      }
    ],
    ...googleSignIn,
    ["expo-secure-store", { faceIDPermission: false }],
    "expo-sqlite",
    "expo-document-picker",
    "expo-image",
    ["./plugins/with-app-variant.js", { variant }],
    isDemo ? "./plugins/with-local-cleartext.js" : "./plugins/with-android-release-signing.js",
    "./plugins/with-gradle-heap.js",
    "./plugins/with-database-backup-exclusion.js"
  ]
};

const appConfig = { expo };

export default appConfig;
