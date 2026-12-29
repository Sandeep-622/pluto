// Raises the Gradle JVM heap for Android builds. Expo's default of 2 GB is tight for a release build
// with R8 minification and four ABIs, so this gives the CI runner (16 GB) room to finish.
// Config plugins are loaded with require(), so this file stays CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withGradleProperties } = require("expo/config-plugins");

const KEY = "org.gradle.jvmargs";
const VALUE = "-Xmx4096m -XX:MaxMetaspaceSize=1024m";

const withGradleHeap = (config) =>
  withGradleProperties(config, (config) => {
    const items = config.modResults;
    const existing = items.find((item) => item.type === "property" && item.key === KEY);
    if (existing) {
      existing.value = VALUE;
    } else {
      items.push({ type: "property", key: KEY, value: VALUE });
    }
    return config;
  });

module.exports = withGradleHeap;
