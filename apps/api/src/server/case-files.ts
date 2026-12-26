import { Worker } from "node:worker_threads";
import { caseFileSchema } from "../../../../packages/shared/src/cases-contract";
import { CaseError } from "./case-domain";
import { z } from "zod";

const resultSchema = z.object({
  bytes: z.instanceof(Uint8Array),
  ...caseFileSchema.omit({ id: true, bytes: true }).shape
}).strict();

export async function validateCaseUpload(bytes: Uint8Array) {
  return new Promise<z.infer<typeof resultSchema>>((resolve, reject) => {
    const worker = new Worker(new URL("./case-file-worker.js", import.meta.url), {
      workerData: { kind: "case-file", bytes }, resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 4 }
    });
    let settled = false;
    const finish = (result?: z.infer<typeof resultSchema>) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      void worker.terminate();
      if (result) resolve(result);
      else reject(new CaseError(422, "invalid-file", "The document is unsupported, malformed, encrypted, unsafe or exceeds processing limits. Use clear JPEG/PNG photos or a plain PDF."));
    };
    const timer = setTimeout(() => finish(), 15_000);
    worker.once("error", () => finish());
    worker.once("exit", () => { if (!settled) finish(); });
    worker.once("message", (message: unknown) => {
      if (!message || typeof message !== "object" || !("ok" in message) || message.ok !== true || !("result" in message)) { finish(); return; }
      const result = resultSchema.safeParse(message.result);
      finish(result.success ? result.data : undefined);
    });
  });
}
