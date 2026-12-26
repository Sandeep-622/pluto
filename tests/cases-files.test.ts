import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, PDFString, StandardFonts } from "../apps/api/node_modules/pdf-lib";
import sharp from "../apps/api/node_modules/sharp";
import { normalizeCaseFile } from "../apps/api/src/case-file-worker";

describe("bounded case document normalization", () => {
  it("counts actual PDF pages and refuses an oversized document instead of truncating it", async () => {
    const pdf = await PDFDocument.create();
    for (let i = 0; i < 11; i++) pdf.addPage();
    await expect(normalizeCaseFile(await pdf.save())).rejects.toThrow("page count");
    pdf.removePage(0);
    const result = await normalizeCaseFile(await pdf.save());
    expect(result.pages).toBe(10);
    expect(result.mime).toBe("application/pdf");
  });
  it("decodes and re-encodes valid images rather than trusting their filename or content type", async () => {
    const image = await sharp({ create: { width: 80, height: 100, channels: 3, background: "white" } }).jpeg().toBuffer();
    const result = await normalizeCaseFile(image);
    expect(result.mime).toBe("image/png");
    expect((await sharp(result.bytes).metadata()).exif).toBeUndefined();
    await expect(normalizeCaseFile(Buffer.from("<svg>untrusted</svg>"))).rejects.toThrow("Only JPEG");
  });
  it("preserves all pages of a plain PDF containing native medical text", async () => {
    const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 2; i++) pdf.addPage([612, 792]).drawText("Hb 8.5 g/dL", { x: 30, y: 600, font, size: 16 });
    const result = await normalizeCaseFile(await pdf.save());
    expect(result.pages).toBe(2);
    expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(2);
  });
  it("does not retain custom document metadata or active PDF attachments", async () => {
    const pdf = await PDFDocument.create(); pdf.addPage(); pdf.setAuthor("Synthetic hidden author");
    const info = pdf.context.lookup(pdf.context.trailerInfo.Info);
    if (info && "set" in info && typeof info.set === "function") info.set(PDFName.of("CustomPatient"), PDFString.of("Synthetic hidden identifier"));
    const normalized = await normalizeCaseFile(await pdf.save());
    const clean = await PDFDocument.load(normalized.bytes);
    expect(clean.getAuthor()).toBe("");
    expect(clean.context.enumerateIndirectObjects().map(([, object]) => object.toString()).join()).not.toContain("Synthetic hidden");
    pdf.getPages()[0].node.set(PDFName.of("Annots"), pdf.context.obj([{}]));
    await expect(normalizeCaseFile(await pdf.save())).rejects.toThrow("Active PDF");
    pdf.getPages()[0].node.delete(PDFName.of("Annots"));
    pdf.catalog.set(PDFName.of("AF"), pdf.context.obj([]));
    await expect(normalizeCaseFile(await pdf.save())).rejects.toThrow("Active PDF");
  });
});
