import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([
    "apps/frontend/web/.next/**",
    "apps/frontend/web/out/**",
    "apps/frontend/mobile/.expo/**",
    "apps/frontend/mobile/android/**",
    "apps/frontend/mobile/ios/**",
    "apps/frontend/mobile/dist/**",
    "apps/frontend/web/next-env.d.ts",
    "apps/api/dist/**",
    "apps/api/.test-host/**",
    "apps/analytics/.evidence/**",
    "apps/analytics/build/**",
    "playwright-report/**",
    "test-results/**"
  ])
]);
