// Puts this commit's JavaScript into an app from build-native.sh, sets the version code and signs the result.
// Run: node scripts/repack-android.mjs <folder from build-native.sh> <folder from bundle-js.sh> <new APK>
// Needs ANDROID_HOME, and for a release ANDROID_VERSION_CODE, ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD and
// ANDROID_KEY_ALIAS. Without a keystore the app gets a new debug key.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setVersionCode } from "./android-manifest.mjs";

const [native, bundle, target] = process.argv.slice(2).map((path) => resolve(path));
if (!target) throw new Error("Usage: node scripts/repack-android.mjs <native folder> <bundle folder> <new APK>");

const run = (command, args, options = {}) => execFileSync(command, args, { stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024, ...options });
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const buildTools = join(process.env.ANDROID_HOME, "build-tools", readdirSync(join(process.env.ANDROID_HOME, "build-tools")).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1));

// Android compiles images into the app, so new JavaScript can only use the ones that are already there.
const images = readdirSync(join(bundle, "assets"), { recursive: true, withFileTypes: true }).filter((file) => file.isFile())
  .map((file) => join(file.parentPath, file.name)).map((file) => `${sha256(readFileSync(file))}  .${file.slice(join(bundle, "assets").length)}`).sort();
const builtIn = readFileSync(join(native, "images.txt"), "utf8").trim().split("\n").sort();
if (images.join("\n") !== builtIn.join("\n")) {
  throw new Error("The JavaScript uses other images than the native build has. Raise the number at the top of scripts/build-native.sh to build it again.");
}

const work = mkdtempSync(join(tmpdir(), "medeula-repack-"));
try {
  const apk = join(work, "app.apk");
  copyFileSync(join(native, "app.apk"), apk);
  mkdirSync(join(work, "assets"));
  copyFileSync(join(bundle, "bundle.hbc"), join(work, "assets/index.android.bundle"));
  // Stored without compression, as in a normal build: the app reads it straight from the APK.
  run("zip", ["-q", "-X", "-0", apk, "assets/index.android.bundle"], { cwd: work });

  const versionCode = process.env.ANDROID_VERSION_CODE;
  if (versionCode) {
    writeFileSync(join(work, "AndroidManifest.xml"), setVersionCode(run("unzip", ["-p", apk, "AndroidManifest.xml"]), Number(versionCode)));
    const config = JSON.parse(run("unzip", ["-p", apk, "assets/app.config"]).toString());
    config.android.versionCode = Number(versionCode);
    writeFileSync(join(work, "assets/app.config"), JSON.stringify(config));
    run("zip", ["-q", "-X", apk, "AndroidManifest.xml", "assets/app.config"], { cwd: work });
  }

  const aligned = join(work, "aligned.apk");
  run(join(buildTools, "zipalign"), ["-P", "16", "4", apk, aligned]);
  let { ANDROID_KEYSTORE_PATH: keystore, ANDROID_KEYSTORE_PASSWORD: password, ANDROID_KEY_ALIAS: alias } = process.env;
  if (!keystore) {
    [keystore, password, alias] = [join(work, "debug.p12"), "android", "androiddebugkey"];
    run("keytool", ["-genkeypair", "-storetype", "PKCS12", "-keystore", keystore, "-storepass", password, "-alias", alias, "-keyalg", "RSA", "-keysize", "2048", "-validity", "365", "-dname", "CN=Android Debug"], { stdio: "pipe" });
  }
  run(join(buildTools, "apksigner"), ["sign", "--ks", keystore, "--ks-type", "PKCS12", "--ks-pass", "env:REPACK_PASSWORD", "--ks-key-alias", alias, "--out", target, aligned], { env: { ...process.env, REPACK_PASSWORD: password } });

  const packed = sha256(run("unzip", ["-p", target, "assets/index.android.bundle"]));
  const expected = sha256(readFileSync(join(bundle, "bundle.hbc")));
  if (packed !== expected) throw new Error("The APK does not hold the JavaScript that was just built.");
  console.log(`Repacked ${target} with JavaScript ${packed.slice(0, 16)}.`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
