import { z } from "zod";
import { bookReleaseRegistrySchema } from "./book-releases";
import { captionRelevanceMethod } from "./book-visual-relevance";
import { googleAudiences } from "./google-audiences";

const configSchema = z.object({
  AZURE_OPENAI_ENDPOINT: z.string().url().refine((value) => new URL(value).protocol === "https:"),
  AZURE_OPENAI_API_KEY: z.string().min(10),
  AZURE_OPENAI_CHAT_DEPLOYMENT: z.string().min(1),
  AZURE_SEARCH_ENDPOINT: z.string().url().refine((value) => new URL(value).protocol === "https:"),
  AZURE_SEARCH_API_KEY: z.string().min(10),
  AZURE_SEARCH_INDEX: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/),
  AZURE_SEARCH_API_VERSION: z.string().default("2026-08-01-preview"),
  AZURE_SEARCH_SEMANTIC_CONFIGURATION: z.string().min(1).optional(),
  ENABLE_WEB_SEARCH: z.enum(["true", "false"]).default("false"),
  CHAT_ENABLED: z.enum(["true", "false"]).default("true"),
  ENABLE_BOOK_VISUALS: z.enum(["true", "false"]).default("false"),
  ENABLE_BOOK_OCR_EVIDENCE: z.enum(["true", "false"]).default("false"),
  BOOK_VISUAL_RELEVANCE_METHOD: z.enum(["cosine-vector-debug-v1", captionRelevanceMethod]).default("cosine-vector-debug-v1"),
  BOOK_SUPPLEMENT_INDEX: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/).optional(),
  BOOK_SUPPLEMENT_RELEASE: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  BOOK_SUPPLEMENT_SOURCE_SHA256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  BOOK_SUPPLEMENT_BOOK_ID: z.literal("khanna-dermatology-std").optional(),
  BOOK_SUPPLEMENT_REGISTRY: z.string().min(1).max(32768).transform((value, context) => {
    try { return JSON.parse(value) as unknown; }
    catch {
      context.addIssue({ code: "custom", message: "Expected the reviewed active-release registry JSON." });
      return z.NEVER;
    }
  }).pipe(bookReleaseRegistrySchema).optional(),
  BOOK_VISUAL_MIN_SCORE: z.string().optional(),
  BOOK_VISUAL_MIN_COSINE_SIMILARITY: z.preprocess(
    (value) => typeof value === "string" && !value.trim() ? NaN : value,
    z.coerce.number().min(-1).max(1)
  ).optional(),
  BOOK_ASSET_CONNECTION_STRING: z.string().min(1).optional(),
  BOOK_ASSET_CONTAINER: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/).refine((value) => value !== "pluto-chat-blobs", "Use a separate book container.").optional(),
  AZURE_OPENAI_EMBEDDING_DEPLOYMENT: z.string().min(1).optional(),
  GOOGLE_CLIENT_IDS: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional()
}).superRefine((config, context) => {
  const audiences = googleAudiences(config);
  if (audiences.length === 0 || audiences.some((id) => id.length < 10)) context.addIssue({ code: "custom", path: ["GOOGLE_CLIENT_IDS"], message: "Set GOOGLE_CLIENT_IDS or GOOGLE_CLIENT_ID to Google client IDs of at least 10 characters." });
  const required = config.ENABLE_BOOK_VISUALS === "true" || config.ENABLE_BOOK_OCR_EVIDENCE === "true"
    ? ["BOOK_SUPPLEMENT_INDEX", "AZURE_OPENAI_EMBEDDING_DEPLOYMENT"] as const : [];
  for (const field of required) if (!config[field]) context.addIssue({ code: "custom", path: [field], message: "Required for enabled supplements." });
  if (required.length) {
    const legacy = ["BOOK_SUPPLEMENT_RELEASE", "BOOK_SUPPLEMENT_SOURCE_SHA256", "BOOK_SUPPLEMENT_BOOK_ID"] as const;
    for (const field of legacy) {
      if (config.BOOK_SUPPLEMENT_REGISTRY ? config[field] !== undefined : !config[field]) {
        context.addIssue({ code: "custom", path: [field], message: "Use a registry or a complete legacy release, never both." });
      }
    }
    if (config.BOOK_SUPPLEMENT_REGISTRY && config.BOOK_VISUAL_MIN_COSINE_SIMILARITY !== undefined) {
      context.addIssue({ code: "custom", path: ["BOOK_VISUAL_MIN_COSINE_SIMILARITY"], message: "Registry releases require their own calibration." });
    }
  }
  if (config.ENABLE_BOOK_VISUALS === "true") {
    for (const field of ["BOOK_ASSET_CONNECTION_STRING", "BOOK_ASSET_CONTAINER"] as const) {
      if (config[field] === undefined) context.addIssue({ code: "custom", path: [field], message: "Required for enabled visuals." });
    }
    if (config.BOOK_SUPPLEMENT_REGISTRY) {
      for (const [id, release] of Object.entries(config.BOOK_SUPPLEMENT_REGISTRY.books)) {
        if (config.BOOK_VISUAL_RELEVANCE_METHOD === captionRelevanceMethod ? release.min_cosine_similarity !== undefined : release.min_cosine_similarity === undefined) context.addIssue({
          code: "custom", path: ["BOOK_SUPPLEMENT_REGISTRY", "books", id], message: "Visual relevance method and calibration differ."
        });
      }
    } else if (config.BOOK_VISUAL_RELEVANCE_METHOD === captionRelevanceMethod ? config.BOOK_VISUAL_MIN_COSINE_SIMILARITY !== undefined : config.BOOK_VISUAL_MIN_COSINE_SIMILARITY === undefined) {
      context.addIssue({ code: "custom", path: ["BOOK_VISUAL_MIN_COSINE_SIMILARITY"], message: "Relevance method and cosine configuration differ." });
    }
    if (config.BOOK_VISUAL_MIN_SCORE !== undefined) context.addIssue({
      code: "custom", path: ["BOOK_VISUAL_MIN_SCORE"],
      message: "Retired RRF threshold. Remove it and calibrate BOOK_VISUAL_MIN_COSINE_SIMILARITY."
    });
  }
});

export function getConfig() {
  const parsed = configSchema.safeParse(process.env);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path[0]))];
    console.error("Invalid server configuration fields:", fields.join(", "));
    throw new Error("The server is not configured. Contact the demo administrator.");
  }
  return { ...parsed.data, GOOGLE_CLIENT_ID: googleAudiences(parsed.data).join(",") };
}
