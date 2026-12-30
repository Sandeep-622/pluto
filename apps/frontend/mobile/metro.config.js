// Metro loads this file with require(), so it stays CommonJS.
/* eslint-disable @typescript-eslint/no-require-imports */
const { createHash } = require("node:crypto");
const { getDefaultConfig } = require("expo/metro-config");
/* eslint-enable @typescript-eslint/no-require-imports */

const isDemo = process.env.APP_VARIANT === "demo";
const config = getDefaultConfig(__dirname);

// `name.demo.ts` replaces `name.ts` in the demo app only. The real app cannot resolve those files, so demo code never
// reaches its bundle.
if (isDemo) config.resolver.sourceExts = ["demo.ts", "demo.tsx", ...config.resolver.sourceExts];

// EXPO_PUBLIC_* values are inlined into cached transforms, so a change in any of them must not reuse the other app's cache.
const publicEnv = Object.entries(process.env).filter(([name]) => name.startsWith("EXPO_PUBLIC_")).sort();
const environment = JSON.stringify([isDemo, publicEnv]);
config.cacheVersion = `${config.cacheVersion ?? ""}:${createHash("sha256").update(environment).digest("hex")}`;

module.exports = config;
