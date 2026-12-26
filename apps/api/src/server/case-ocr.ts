import { z } from "zod";
import type { CaseFile, OcrPage } from "../../../../packages/shared/src/cases-contract";
import { caseLimits } from "../../../../packages/shared/src/cases-contract";
import { requireCase } from "./case-domain";
import type { CaseOcrCredentials } from "./case-config";

const span = z.object({ offset: z.number().int().nonnegative(), length: z.number().int().nonnegative() });
const resultSchema = z.object({
  status: z.enum(["notStarted", "running", "succeeded", "failed"]),
  analyzeResult: z.object({
    content: z.string().max(200_000),
    pages: z.array(z.object({
      pageNumber: z.number().int().positive(),
      width: z.number().positive().optional(), height: z.number().positive().optional(),
      spans: z.array(span).min(1),
      words: z.array(z.object({
        span, confidence: z.number().min(0).max(1),
        polygon: z.array(z.number().finite()).min(8).max(8).optional()
      })).default([])
    })).max(caseLimits.pages),
    styles: z.array(z.object({ isHandwritten: z.boolean().optional(), spans: z.array(span).default([]) })).default([])
  }).optional()
});

export async function boundedProviderJson(response: Response, maxBytes = 4 * 1024 * 1024): Promise<unknown> {
  const reader = response.body?.getReader();
  requireCase(reader, 502, "provider-body", "The provider returned no response body.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      requireCase(size <= maxBytes, 502, "provider-limit", "The provider response exceeded the processing limit.");
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } finally { await reader.cancel(); reader.releaseLock(); }
}

export function checkedOcrUrl(url: string, config: Pick<CaseOcrCredentials, "CASE_OCR_ENDPOINT">): string {
  const parsed = new URL(url);
  requireCase(parsed.origin === new URL(config.CASE_OCR_ENDPOINT).origin
    && /^\/documentintelligence\/documentModels\/prebuilt-read\/analyzeResults\/[a-zA-Z0-9-]+$/u.test(parsed.pathname)
    && !parsed.username && !parsed.password,
  502, "ocr-operation", "The OCR provider returned an invalid operation reference.");
  parsed.search = "?api-version=2024-11-30";
  return parsed.href;
}
export async function submitCaseOcr(bytes: Uint8Array, file: CaseFile, config: CaseOcrCredentials, signal: AbortSignal): Promise<string> {
  const url = `${config.CASE_OCR_ENDPOINT.replace(/\/$/u, "")}/documentintelligence/documentModels/prebuilt-read:analyze?api-version=2024-11-30&stringIndexType=utf16CodeUnit`;
  const response = await fetch(url, {
    method: "POST", redirect: "error", signal,
    headers: { "Ocp-Apim-Subscription-Key": config.CASE_OCR_API_KEY, "Content-Type": file.mime },
    body: new Uint8Array(bytes).buffer
  });
  requireCase(response.status === 202, 502, "ocr-submit", "OCR submission did not complete successfully. Its outcome must be reconciled before another paid attempt.");
  const location = response.headers.get("operation-location");
  requireCase(location, 502, "ocr-operation", "OCR did not return an operation reference. Do not resubmit automatically.");
  return checkedOcrUrl(location, config);
}
export async function pollCaseOcr(operation: string, file: CaseFile, config: CaseOcrCredentials, signal: AbortSignal): Promise<OcrPage[] | undefined> {
  const response = await fetch(checkedOcrUrl(operation, config), {
    redirect: "error", signal,
    headers: { "Ocp-Apim-Subscription-Key": config.CASE_OCR_API_KEY }
  });
  requireCase(response.ok, 502, "ocr-poll", "OCR status could not be read. The saved operation can be checked without resubmitting the document.");
  const result = resultSchema.parse(await boundedProviderJson(response));
  if (result.status === "running" || result.status === "notStarted") return undefined;
  requireCase(result.status === "succeeded" && result.analyzeResult, 502, "ocr-failed", "OCR failed. No clinical analysis was performed.");
  const analysis = result.analyzeResult;
  requireCase(analysis.pages.length === file.pages
    && new Set(analysis.pages.map((p) => p.pageNumber)).size === file.pages
    && analysis.pages.every((p) => p.pageNumber <= file.pages),
  502, "ocr-pages", "OCR did not return every submitted page. The case is incomplete.");
  return analysis.pages.map((page): OcrPage => {
    const start = Math.min(...page.spans.map((s) => s.offset));
    const end = Math.max(...page.spans.map((s) => s.offset + s.length));
    requireCase(end <= analysis.content.length && end >= start, 502, "ocr-spans", "OCR returned invalid text locations.");
    requireCase(page.spans.every((s) => s.length > 0 && s.offset + s.length <= analysis.content.length)
      && page.words.every((w) => w.span.length > 0 && w.span.offset >= start && w.span.offset + w.span.length <= end),
    502, "ocr-spans", "OCR returned invalid word locations.");
    const text = analysis.content.slice(start, end);
    requireCase(text.trim().length && text.length <= caseLimits.textCharacters, 422, "ocr-unreadable", "A source page was empty or exceeds the supported text limit.");
    return {
      id: `${file.id}:${page.pageNumber}`, fileId: file.id, page: page.pageNumber, text,
      handwritten: analysis.styles.some((style) => style.isHandwritten && style.spans.some((s) => s.offset < end && s.offset + s.length > start)),
      words: page.words.map((word) => ({
        start: word.span.offset - start, length: word.span.length, confidence: word.confidence,
        ...(word.polygon && page.width && page.height ? { bounds: {
          x: Math.max(0, Math.min(1, Math.min(...word.polygon.filter((_, i) => i % 2 === 0)) / page.width)),
          y: Math.max(0, Math.min(1, Math.min(...word.polygon.filter((_, i) => i % 2 === 1)) / page.height)),
          width: Math.max(0, Math.min(1, (Math.max(...word.polygon.filter((_, i) => i % 2 === 0)) - Math.min(...word.polygon.filter((_, i) => i % 2 === 0))) / page.width)),
          height: Math.max(0, Math.min(1, (Math.max(...word.polygon.filter((_, i) => i % 2 === 1)) - Math.min(...word.polygon.filter((_, i) => i % 2 === 1))) / page.height))
        } } : {})
      })).filter((word) => word.start >= 0 && word.start + word.length <= text.length)
    };
  });
}
export async function deleteCaseOcr(operation: string, config: CaseOcrCredentials, signal: AbortSignal): Promise<void> {
  const response = await fetch(checkedOcrUrl(operation, config), {
    method: "DELETE", redirect: "error", signal,
    headers: { "Ocp-Apim-Subscription-Key": config.CASE_OCR_API_KEY }
  });
  requireCase(response.ok || response.status === 404, 502, "ocr-cleanup", "OCR provider-result deletion still needs reconciliation.");
}
