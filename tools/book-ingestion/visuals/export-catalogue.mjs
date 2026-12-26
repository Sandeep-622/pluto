import { build } from "../../../apps/api/node_modules/esbuild/lib/main.js";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if (Number(process.versions.node.split(".")[0]) !== 24) throw new Error("Use Node.js 24 to export the application catalogue.");
const root = fileURLToPath(new URL("../../..", import.meta.url));
const result = await build({
  stdin: {
    contents: `import { bookCatalog, indexedMetadata } from "./apps/api/src/server/book-catalog.ts";
      console.log(JSON.stringify({schema_version: 1, books: bookCatalog.map(book => {
        const {book_id, ...metadata} = indexedMetadata(book);
        return {book_id, metadata};
      })}));`,
    resolveDir: root
  },
  bundle: true, platform: "node", target: "node24", format: "esm", write: false
});
const exported = spawnSync(process.execPath, ["--input-type=module"], {
  input: result.outputFiles[0].text, encoding: "utf8"
});
if (exported.error) throw exported.error;
if (exported.status !== 0) throw new Error(`Catalogue export failed: ${exported.stderr}`);
process.stdout.write(exported.stdout);
