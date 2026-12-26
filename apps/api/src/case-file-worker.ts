import { parentPort, workerData } from "node:worker_threads";
import { PDFArray, PDFDict, PDFDocument, PDFName, type PDFObject } from "pdf-lib";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { caseLimits } from "../../../packages/shared/src/cases-contract";

export async function normalizeCaseFile(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > caseLimits.bytes) throw new Error("File size is outside the case limits.");
  const buffer = Buffer.from(bytes);
  let normalized: Uint8Array;
  let mime: "application/pdf" | "image/jpeg" | "image/png";
  let pages = 1;
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    const pdf = await PDFDocument.load(buffer, { ignoreEncryption: false, updateMetadata: false, throwOnInvalidObject: true });
    pages = pdf.getPageCount();
    if (pages < 1 || pages > caseLimits.pages) throw new Error("PDF page count is outside the case limits.");
    const objects = pdf.context.enumerateIndirectObjects();
    if (objects.length > 10_000) throw new Error("PDF object limit exceeded.");
    const blocked = new Set(["JS", "JavaScript", "OpenAction", "AA", "Launch", "EmbeddedFiles", "AF", "EF", "F", "Annots", "XFA", "RichMedia", "AcroForm", "SubmitForm", "ImportData", "GoToR", "GoToE", "URI", "Sound", "Movie"]);
    let visited = 0;
    const inspect = (object: PDFObject, depth: number) => {
      if (++visited > 30_000 || depth > 30) throw new Error("PDF structure limit exceeded.");
      if (object instanceof PDFDict) {
        object.delete(PDFName.of("Metadata"));
        const annotations = object.get(PDFName.of("Annots"));
        if (annotations) {
          const resolved = pdf.context.lookup(annotations);
          if (resolved instanceof PDFArray && resolved.size() === 0) object.delete(PDFName.of("Annots"));
        }
        for (const key of object.keys()) if (blocked.has(key.decodeText())) throw new Error("Active PDF content is not supported.");
        const action = object.get(PDFName.of("S"));
        if (action instanceof PDFName && blocked.has(action.decodeText())) throw new Error("PDF actions are not supported.");
        for (const [, child] of object.entries()) inspect(child, depth + 1);
      }
      if (object instanceof PDFArray) for (const child of object.asArray()) inspect(child, depth + 1);
      if ("dict" in object && object.dict instanceof PDFDict) inspect(object.dict, depth + 1);
    };
    for (const [, object] of objects) inspect(object, 0);
    const clean = await PDFDocument.create();
    for (const page of await clean.copyPages(pdf, pdf.getPageIndices())) clean.addPage(page);
    clean.setAuthor(""); clean.setTitle(""); clean.setSubject(""); clean.setKeywords([]);
    clean.setCreator(""); clean.setProducer("");
    clean.setCreationDate(new Date(0)); clean.setModificationDate(new Date(0));
    normalized = await clean.save();
    mime = "application/pdf";
  } else {
    const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const png = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (!jpeg && !png) throw new Error("Only JPEG, PNG and PDF are supported.");
    const image = sharp(buffer, { limitInputPixels: 20_000_000, failOn: "warning", animated: false });
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height || metadata.width < 50 || metadata.height < 50
      || metadata.width > 10_000 || metadata.height > 10_000 || (metadata.pages ?? 1) !== 1) {
      throw new Error("Image dimensions or page count are unsupported.");
    }
    normalized = await image.rotate().png().toBuffer();
    mime = "image/png";
  }
  if (normalized.length > caseLimits.bytes) throw new Error("The normalized document exceeds the case limit.");
  return {
    bytes: normalized, mime, pages,
    kind: mime === "application/pdf" ? "pdf" as const : "photo" as const,
    sha256: createHash("sha256").update(normalized).digest("hex")
  };
}

if (parentPort && workerData && typeof workerData === "object" && workerData.kind === "case-file") {
  normalizeCaseFile(workerData.bytes as Uint8Array).then(
    (result) => parentPort!.postMessage({ ok: true, result }),
    () => parentPort!.postMessage({ ok: false })
  );
}
