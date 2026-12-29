// Ties a generated native project to the APP_VARIANT it was generated for, so the demo JavaScript (and its test
// sign-in) can never be bundled into the real app by building one variant's project with the other's environment.
// Config plugins are loaded with require(), so this file stays CommonJS.
/* eslint-disable @typescript-eslint/no-require-imports */
const { appendFileSync, readFileSync, existsSync } = require("node:fs");
const { join } = require("node:path");
const { withAppBuildGradle, withDangerousMod } = require("expo/config-plugins");
/* eslint-enable @typescript-eslint/no-require-imports */

const gradleGuard = (variant) => `
// medeula-app-variant
if ((System.getenv("APP_VARIANT") ?: "production") != "${variant}") {
    throw new GradleException("This android folder was generated for the ${variant} app. Set APP_VARIANT to match, or run prebuild:android again.")
}
`;

const withGradleGuard = (config, variant) =>
  withAppBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes("// medeula-app-variant")) config.modResults.contents += gradleGuard(variant);
    return config;
  });

// Xcode build phases do not inherit the shell environment, but they do source this file.
const withXcodeEnv = (config, variant) =>
  withDangerousMod(config, [
    "ios",
    (config) => {
      const file = join(config.modRequest.platformProjectRoot, ".xcode.env");
      const current = existsSync(file) ? readFileSync(file, "utf8") : "";
      if (!current.includes("APP_VARIANT")) appendFileSync(file, `\nexport APP_VARIANT=${variant}\n`);
      return config;
    }
  ]);

module.exports = (config, { variant }) => withXcodeEnv(withGradleGuard(config, variant), variant);
