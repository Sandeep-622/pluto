import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([".next/**", "out/**", "api/dist/**", "api/.test-host/**", "next-env.d.ts", "playwright-report/**", "test-results/**", "analytics/.evidence/**", "analytics/build/**"])
]);
