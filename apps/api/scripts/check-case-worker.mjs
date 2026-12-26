import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { Worker } from "node:worker_threads";

const stage = resolve(process.argv[2] ?? "apps/api");
const require = createRequire(join(stage, "package.json"));
const sharp = require("sharp");
const { PDFDocument } = require("pdf-lib");
async function normalize(bytes) {
  const worker = new Worker(join(stage, "dist", "case-file-worker.js"), { workerData: { kind: "case-file", bytes } });
  const timer = setTimeout(() => { void worker.terminate(); }, 15000);
  try {
    return await new Promise((accept, reject) => {
      worker.once("error", reject);
      worker.once("exit", () => reject(new Error("Packaged case worker exited without a result.")));
      worker.once("message", (message) => message.ok ? accept(message.result) : reject(new Error("Packaged case validation failed.")));
    });
  } finally { clearTimeout(timer); await worker.terminate(); }
}
const image = await sharp({ create: { width: 80, height: 100, channels: 3, background: "white" } }).jpeg().toBuffer();
const normalizedImage = await normalize(image);
assert.equal(normalizedImage.mime, "image/png");
assert.equal((await sharp(normalizedImage.bytes).metadata()).width, 80);
const pdf = await PDFDocument.create(); pdf.addPage();
const normalizedPdf = await normalize(await pdf.save());
assert.equal(normalizedPdf.mime, "application/pdf");
assert.equal(normalizedPdf.pages, 1);
console.log(`Packaged case worker: JPEG/PDF passed on ${process.platform}/${process.arch}, Node ${process.versions.node}.`);
