import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const repoPath = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": repoPath("./apps/frontend/web/src"),
      "@api": repoPath("./apps/api/src"),
      "@pluto/shared": repoPath("./packages/shared/src"),
      "@azure/functions": repoPath("./apps/api/node_modules/@azure/functions"),
      "@azure/data-tables": repoPath("./apps/api/node_modules/@azure/data-tables"),
      "@azure/storage-blob": repoPath("./apps/api/node_modules/@azure/storage-blob"),
      "google-auth-library": repoPath("./apps/api/node_modules/google-auth-library")
    }
  },
  test: { include: ["tests/**/*.test.ts", "apps/frontend/mobile/tests/**/*.test.ts"], environment: "node" }
});
