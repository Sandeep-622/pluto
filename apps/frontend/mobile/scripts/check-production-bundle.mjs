// Exports the real app's production JavaScript and fails if any demo code reached it.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = fileURLToPath(new URL("..", import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), "medeula-export-"));
const forbidden = ["pluto-test-sig", "demo@medeula.test", "images.medeula.test", "localhost:7071"];

const env = { ...process.env };
delete env.APP_VARIANT;
// Placeholders keep this check runnable without the real public values.
env.EXPO_PUBLIC_API_BASE_URL ||= "https://api.example.com";
env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||= "check.apps.googleusercontent.com";

try {
  // --no-bytecode keeps the bundle as text, so the search below sees every string in it.
  execFileSync("bunx", ["expo", "export", "--platform", "android", "--platform", "ios", "--no-bytecode", "--output-dir", outDir], { cwd: appDir, env, stdio: "inherit" });
  const bundles = readdirSync(outDir, { recursive: true, encoding: "utf8" }).filter((file) => /\.(js|hbc)$/.test(file));
  if (bundles.length < 2) throw new Error(`Expected an Android and an iOS bundle, found ${bundles.length}.`);
  for (const file of bundles) {
    const source = readFileSync(join(outDir, file), "utf8");
    if (!source.includes("api/")) throw new Error(`${file} does not look like the app bundle.`);
    const found = forbidden.filter((text) => source.includes(text));
    if (found.length) throw new Error(`Demo code is in the production bundle ${file}: ${found.join(", ")}`);
  }
  console.log(`No demo code in ${bundles.length} production bundles.`);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
