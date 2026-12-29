import type { ExpoConfig } from "expo/config";

// versionCode must increase on every Android release. CI sets ANDROID_VERSION_CODE to the workflow run number.
const expo: ExpoConfig = {
  name: "Medeula",
  slug: "medeula",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "medeula",
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: "com.medeula.pluto",
    supportsTablet: false
  },
  android: {
    package: "com.medeula.app",
    versionCode: Number(process.env.ANDROID_VERSION_CODE ?? 1),
    adaptiveIcon: {
      backgroundColor: "#E6F4FE",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png"
    },
    predictiveBackGestureEnabled: false
  },
  plugins: [
    "expo-router",
    [
      "expo-splash-screen",
      {
        backgroundColor: "#208AEF",
        image: "./assets/images/splash-icon.png",
        imageWidth: 76
      }
    ],
    "@react-native-google-signin/google-signin",
    "expo-secure-store",
    "./plugins/with-android-release-signing.js",
    "./plugins/with-gradle-heap.js"
  ]
};

const appConfig = { expo };

export default appConfig;
