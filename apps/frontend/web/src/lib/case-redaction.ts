import { caseLimits } from "@pluto/shared/cases-contract";

export type RedactionBox = { x: number; y: number; width: number; height: number };
export type RedactionSource = {
  pages: number;
  pdf: boolean;
  render: (page: number, canvas: HTMLCanvasElement) => Promise<void>;
  close: () => Promise<void>;
};
const maxPixels = 8_000_000;

export function boundedBox(box: RedactionBox): RedactionBox {
  const x = Math.max(0, Math.min(1, box.x)), y = Math.max(0, Math.min(1, box.y));
  return { x, y, width: Math.max(0, Math.min(1 - x, box.width)), height: Math.max(0, Math.min(1 - y, box.height)) };
}
export async function openRedactionSource(file: File): Promise<RedactionSource> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-") {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/case-pdf.worker.min.mjs";
    const task = pdfjs.getDocument({
      data: bytes, enableXfa: false, stopAtErrors: true,
      standardFontDataUrl: `${window.location.origin}/case-pdf-fonts/`,
      useWasm: false, disableFontFace: true, isOffscreenCanvasSupported: false
    });
    let document: Awaited<typeof task.promise>;
    try { document = await task.promise; }
    catch (error) { await task.destroy(); throw error; }
    if (document.numPages > caseLimits.pages) { await task.destroy(); throw new Error("The PDF exceeds ten pages."); }
    return {
      pages: document.numPages, pdf: true,
      async render(number, canvas) {
        const page = await document.getPage(number), natural = page.getViewport({ scale: 1 });
        const scale = Math.min(3, Math.sqrt(maxPixels / (natural.width * natural.height)), 6000 / Math.max(natural.width, natural.height));
        const viewport = page.getViewport({ scale });
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("This browser cannot render a redacted PDF.");
        await page.render({ canvas, canvasContext: context, viewport, background: "white" }).promise;
        page.cleanup();
      },
      close: () => task.destroy()
    };
  }
  const bitmap = await createImageBitmap(file);
  return {
    pages: 1, pdf: false,
    async render(_number, canvas) {
      const scale = Math.min(1, Math.sqrt(maxPixels / (bitmap.width * bitmap.height)));
      canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser cannot render a redacted image.");
      context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    },
    close: async () => bitmap.close()
  };
}
export function paintRedactions(canvas: HTMLCanvasElement, boxes: RedactionBox[]) {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw redactions.");
  context.fillStyle = "black";
  for (const raw of boxes) {
    const box = boundedBox(raw);
    // Cover antialiased edge pixels too; never rely on a reversible PDF overlay.
    context.fillRect(Math.floor(box.x * canvas.width) - 2, Math.floor(box.y * canvas.height) - 2,
      Math.ceil(box.width * canvas.width) + 4, Math.ceil(box.height * canvas.height) + 4);
  }
}
async function canvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Redacted page export failed.")), "image/png"));
}
export async function flattenRedactedSource(source: RedactionSource, boxes: Record<number, RedactionBox[]>): Promise<Blob> {
  const canvas = document.createElement("canvas");
  try {
    if (!source.pdf) {
      await source.render(1, canvas); paintRedactions(canvas, boxes[1] ?? []);
      const blob = await canvasPng(canvas);
      if (blob.size > caseLimits.bytes) throw new Error("The redacted image exceeds 25 MB.");
      return blob;
    }
    const { PDFDocument } = await import("pdf-lib"), output = await PDFDocument.create();
    let renderedBytes = 0;
    for (let page = 1; page <= source.pages; page++) {
      await source.render(page, canvas); paintRedactions(canvas, boxes[page] ?? []);
      const png = await canvasPng(canvas);
      renderedBytes += png.size;
      if (renderedBytes > caseLimits.bytes) throw new Error("The lossless redacted pages exceed 25 MB. Use an explicitly smaller document; no pages were silently dropped.");
      const image = await output.embedPng(await png.arrayBuffer());
      const width = 612, height = width * canvas.height / canvas.width;
      output.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
    }
    output.setTitle(""); output.setAuthor(""); output.setSubject(""); output.setKeywords([]);
    output.setCreator(""); output.setProducer(""); output.setCreationDate(new Date(0)); output.setModificationDate(new Date(0));
    const bytes = await output.save();
    if (bytes.length > caseLimits.bytes) throw new Error("The flattened redacted PDF exceeds 25 MB.");
    return new Blob([new Uint8Array(bytes).buffer], { type: "application/pdf" });
  } finally { canvas.width = 0; canvas.height = 0; }
}
