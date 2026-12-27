import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const mobileDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webOutDir = resolve(mobileDir, "../web/out");
const androidDir = resolve(mobileDir, "android");
const pkg = JSON.parse(readFileSync(resolve(mobileDir, "package.json"), "utf8"));

if (!existsSync(resolve(webOutDir, "index.html"))) {
  throw new Error(`Missing web build at ${webOutDir}. Run "bun run build" from the repository root first.`);
}

const clean = process.argv.includes("--clean");
if (clean && existsSync(androidDir)) {
  rmSync(androidDir, { recursive: true, force: true });
}

const runCap = (args) => {
  execFileSync("bunx", ["cap", ...args], { cwd: mobileDir, stdio: "inherit" });
};

if (!existsSync(androidDir)) {
  runCap(["add", "android"]);
}

const rawVersionCode = process.env.ANDROID_VERSION_CODE ?? "1";
if (!/^\d+$/.test(rawVersionCode) || Number.parseInt(rawVersionCode, 10) < 1) {
  throw new Error(`ANDROID_VERSION_CODE must be a positive integer, got: ${rawVersionCode}`);
}
const versionCode = Number.parseInt(rawVersionCode, 10);

patchAppBuildGradle(resolve(androidDir, "app/build.gradle"), {
  versionCode,
  versionName: pkg.version
});
patchAndroidManifest(resolve(androidDir, "app/src/main/AndroidManifest.xml"));
writeMedeulaIcons(resolve(androidDir, "app/src/main/res"));

runCap(["sync", "android"]);

function patchAppBuildGradle(gradlePath, { versionCode: code, versionName }) {
  let content = readFileSync(gradlePath, "utf8");

  if (!/\bversionCode\s+\d+/.test(content)) {
    throw new Error(`Could not find versionCode in ${gradlePath}`);
  }
  if (!/\bversionName\s+"[^"]*"/.test(content)) {
    throw new Error(`Could not find versionName in ${gradlePath}`);
  }
  content = content
    .replace(/\bversionCode\s+\d+/, `versionCode ${code}`)
    .replace(/\bversionName\s+"[^"]*"/, `versionName "${versionName}"`);

  const signingMarker = "// med-release-signing";
  if (!content.includes(signingMarker)) {
    const signingBlock = `    ${signingMarker}
    signingConfigs {
        release {
            def keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
            def keystorePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            def keyAliasValue = System.getenv("ANDROID_KEY_ALIAS") ?: "pluto-release"
            if (keystorePath && keystorePassword) {
                storeFile file(keystorePath)
                storePassword keystorePassword
                keyAlias keyAliasValue
                keyPassword keystorePassword
            }
        }
    }
    buildTypes {`;

    if (!content.includes("    buildTypes {")) {
      throw new Error(`Could not find buildTypes block in ${gradlePath}`);
    }
    content = content.replace("    buildTypes {", signingBlock);

    const releaseMatch = content.match(/(buildTypes\s*\{\s*release\s*\{)/);
    if (!releaseMatch) {
      throw new Error(`Could not find buildTypes.release block in ${gradlePath}`);
    }
    content = content.replace(
      releaseMatch[0],
      `${releaseMatch[0]}\n            signingConfig signingConfigs.release`
    );

    content += `
gradle.taskGraph.whenReady { taskGraph ->
    def isRelease = taskGraph.allTasks.any { task ->
        def name = task.name.toLowerCase()
        name.contains("release") && (name.contains("assemble") || name.contains("bundle") || name.contains("package"))
    }
    if (isRelease) {
        def missing = ["ANDROID_KEYSTORE_PATH", "ANDROID_KEYSTORE_PASSWORD"].findAll { !System.getenv(it) }
        if (!missing.isEmpty()) {
            throw new GradleException("Release build requires environment variables: " + missing.join(", "))
        }
    }
}
`;
  }

  writeFileSync(gradlePath, content);
}

function patchAndroidManifest(manifestPath) {
  const content = readFileSync(manifestPath, "utf8");
  if (!/android:allowBackup="(true|false)"/.test(content)) {
    throw new Error(`Could not find android:allowBackup attribute in ${manifestPath}`);
  }
  // Prevent Android cloud/ADB backups from copying WebView localStorage (which stores the Google ID token).
  const updated = content.replace(/android:allowBackup="(true|false)"/, 'android:allowBackup="false"');
  writeFileSync(manifestPath, updated);
}

function writeMedeulaIcons(resDir) {
  // Capacitor's Android template places its default foreground in drawable-v24/, which wins over drawable/ on API 24+.
  const drawableV24Dir = resolve(resDir, "drawable-v24");
  const valuesDir = resolve(resDir, "values");
  const mipmapAnydpiDir = resolve(resDir, "mipmap-anydpi-v26");
  mkdirSync(drawableV24Dir, { recursive: true });
  mkdirSync(valuesDir, { recursive: true });
  mkdirSync(mipmapAnydpiDir, { recursive: true });

  // Vector foreground derived from apps/frontend/web/src/app/icon.svg, centered inside the 108dp adaptive safe zone.
  const foregroundXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:translateX="24"
        android:translateY="24"
        android:scaleX="0.6"
        android:scaleY="0.6">
        <path
            android:pathData="M50.00,50.00L50.00,20.00M50.00,20.00L75.98,35.00M50.00,50.00L75.98,35.00M75.98,35.00L75.98,65.00M50.00,50.00L75.98,65.00M75.98,65.00L50.00,80.00M50.00,50.00L50.00,80.00M50.00,80.00L24.02,65.00M50.00,50.00L24.02,65.00M24.02,65.00L24.02,35.00M50.00,50.00L24.02,35.00M24.02,35.00L50.00,20.00"
            android:strokeColor="#0B0D12"
            android:strokeWidth="3.6"
            android:strokeLineCap="round" />
        <path
            android:fillColor="#0B0D12"
            android:pathData="M52.21,39.68Q50.00,38.40 47.79,39.68L42.16,42.92Q39.95,44.20 39.95,46.75L39.95,53.25Q39.95,55.80 42.16,57.08L47.79,60.32Q50.00,61.60 52.21,60.32L57.84,57.08Q60.05,55.80 60.05,53.25L60.05,46.75Q60.05,44.20 57.84,42.92ZM52.21,9.68Q50.00,8.40 47.79,9.68L42.16,12.92Q39.95,14.20 39.95,16.75L39.95,23.25Q39.95,25.80 42.16,27.08L47.79,30.32Q50.00,31.60 52.21,30.32L57.84,27.08Q60.05,25.80 60.05,23.25L60.05,16.75Q60.05,14.20 57.84,12.92ZM78.19,24.68Q75.98,23.40 73.77,24.68L68.14,27.92Q65.93,29.20 65.93,31.75L65.93,38.25Q65.93,40.80 68.14,42.08L73.77,45.32Q75.98,46.60 78.19,45.32L83.82,42.08Q86.03,40.80 86.03,38.25L86.03,31.75Q86.03,29.20 83.82,27.92ZM78.19,54.68Q75.98,53.40 73.77,54.68L68.14,57.92Q65.93,59.20 65.93,61.75L65.93,68.25Q65.93,70.80 68.14,72.08L73.77,75.32Q75.98,76.60 78.19,75.32L83.82,72.08Q86.03,70.80 86.03,68.25L86.03,61.75Q86.03,59.20 83.82,57.92ZM52.21,69.68Q50.00,68.40 47.79,69.68L42.16,72.92Q39.95,74.20 39.95,76.75L39.95,83.25Q39.95,85.80 42.16,87.08L47.79,90.32Q50.00,91.60 52.21,90.32L57.84,87.08Q60.05,85.80 60.05,83.25L60.05,76.75Q60.05,74.20 57.84,72.92ZM26.23,54.68Q24.02,53.40 21.81,54.68L16.18,57.92Q13.97,59.20 13.97,61.75L13.97,68.25Q13.97,70.80 16.18,72.08L21.81,75.32Q24.02,76.60 26.23,75.32L31.86,72.08Q34.07,70.80 34.07,68.25L34.07,61.75Q34.07,59.20 31.86,57.92ZM26.23,24.68Q24.02,23.40 21.81,24.68L16.18,27.92Q13.97,29.20 13.97,31.75L13.97,38.25Q13.97,40.80 16.18,42.08L21.81,45.32Q24.02,46.60 26.23,45.32L31.86,42.08Q34.07,40.80 34.07,38.25L34.07,31.75Q34.07,29.20 31.86,27.92Z" />
    </group>
</vector>
`;

  const backgroundXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FFFFFF</color>
</resources>
`;

  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;

  writeFileSync(resolve(drawableV24Dir, "ic_launcher_foreground.xml"), foregroundXml);
  writeFileSync(resolve(valuesDir, "ic_launcher_background.xml"), backgroundXml);
  writeFileSync(resolve(mipmapAnydpiDir, "ic_launcher.xml"), adaptiveXml);
  writeFileSync(resolve(mipmapAnydpiDir, "ic_launcher_round.xml"), adaptiveXml);
}
