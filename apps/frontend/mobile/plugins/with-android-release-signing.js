// Signs Android release builds with the CI release keystore.
//
// CI exports ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD and ANDROID_KEY_ALIAS. This plugin adds a
// release signing config that reads them and points buildTypes.release at it. The debug signing config
// is left unchanged, and release builds fail instead of falling back to the debug key.
// Config plugins are loaded with require(), so this file stays CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { CodeGenerator, withAppBuildGradle } = require("expo/config-plugins");

const TAG = "pluto-release-signing";

const RELEASE_SIGNING_CONFIG = `        release {
            def keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (keystorePath) {
                storeFile file(keystorePath)
            }
            storeType "pkcs12"
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
        }`;

// Evaluated only when a release task is requested, so debug builds never need these variables.
const RELEASE_TASK_GUARD = `gradle.taskGraph.whenReady { graph ->
    def releaseTasks = [":app:assembleRelease", ":app:bundleRelease"]
    if (releaseTasks.any { graph.hasTask(it) }) {
        def missing = ["ANDROID_KEYSTORE_PATH", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS"].findAll { !System.getenv(it) }
        if (!missing.isEmpty()) {
            throw new GradleException("Release builds need these environment variables: " + missing.join(", "))
        }
    }
}`;

// Returns the offsets of the "{" that opens the first block matching `header` at or after `from`,
// and of its matching "}".
function findBlock(source, label, header, from) {
  const pattern = new RegExp(header.source, "gm");
  pattern.lastIndex = from;
  const match = pattern.exec(source);
  if (!match) {
    throw new Error(`Could not find the ${label} block in android/app/build.gradle.`);
  }
  const open = match.index + match[0].length - 1;
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return { open, close: index };
    }
  }
  throw new Error("Unbalanced braces in android/app/build.gradle.");
}

// Changes only the signingConfig line inside buildTypes.release. The debug build type is not touched.
function pointReleaseBuildTypeAtReleaseSigning(source) {
  const android = findBlock(source, "android", /^android[ \t]*\{/m, 0);
  const buildTypes = findBlock(source, "buildTypes", /^[ \t]*buildTypes[ \t]*\{/m, android.open);
  const release = findBlock(source, "buildTypes.release", /^[ \t]*release[ \t]*\{/m, buildTypes.open);
  const body = source.slice(release.open, release.close);
  if (/^[ \t]*signingConfig[ \t]+signingConfigs\.release[ \t]*$/m.test(body)) return source;

  const debugSigningLine = /^([ \t]*)signingConfig[ \t]+signingConfigs\.debug[ \t]*$/m;
  if (!debugSigningLine.test(body)) {
    throw new Error("Expected buildTypes.release to use signingConfigs.debug in android/app/build.gradle.");
  }
  const updatedBody = body.replace(debugSigningLine, "$1signingConfig signingConfigs.release");
  return source.slice(0, release.open) + updatedBody + source.slice(release.close);
}

function applyReleaseSigning(source) {
  const withSigningConfig = CodeGenerator.mergeContents({
    src: source,
    newSrc: RELEASE_SIGNING_CONFIG,
    tag: TAG,
    anchor: /^\s*signingConfigs\s*\{/,
    offset: 1,
    comment: "        //"
  }).contents;
  const withReleaseBuildType = pointReleaseBuildTypeAtReleaseSigning(withSigningConfig);
  return CodeGenerator.mergeContents({
    src: withReleaseBuildType,
    newSrc: RELEASE_TASK_GUARD,
    tag: `${TAG}-task-guard`,
    anchor: /^android\s*\{/,
    offset: 0,
    comment: "//"
  }).contents;
}

const withAndroidReleaseSigning = (config) =>
  withAppBuildGradle(config, (config) => {
    if (config.modResults.language !== "groovy") {
      throw new Error("Release signing expects a Groovy android/app/build.gradle.");
    }
    config.modResults.contents = applyReleaseSigning(config.modResults.contents);
    return config;
  });

module.exports = withAndroidReleaseSigning;
