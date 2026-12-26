import { z } from "zod";
import { googleAudiences } from "./google-audiences";

const subjects = z.string().default("").transform((s) => s.split(",").map((v) => v.trim()).filter(Boolean));
const httpsEndpoint = z.string().url().refine((s) => {
  const u = new URL(s);
  return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash;
});
const settingsSchema = z.object({
  ENABLE_CASE_ANALYSIS: z.enum(["true", "false"]).default("false"),
  ENABLE_CASE_REVIEW: z.enum(["true", "false"]).default("false"),
  CASE_REVIEWER_SUBJECTS: subjects,
  GOOGLE_CLIENT_IDS: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  CASE_STORAGE_CONNECTION_STRING: z.string().min(1).optional()
}).superRefine((value, context) => {
  const audiences = googleAudiences(value);
  if (audiences.length === 0 || audiences.some((id) => id.length < 10)) context.addIssue({ code: "custom", path: ["GOOGLE_CLIENT_IDS"], message: "Google client IDs are not configured." });
});
export function getCaseSettings() {
  const value = settingsSchema.safeParse(process.env);
  if (!value.success) throw new Error("Case feature configuration is invalid.");
  return { ...value.data, GOOGLE_CLIENT_ID: googleAudiences(value.data).join(",") };
}
export type CaseSettings = ReturnType<typeof getCaseSettings>;

export const caseRatesSchema = z.object({
  version: z.string().min(1).max(100),
  validUntil: z.string().datetime({ offset: true }),
  inputPerMillionUsd: z.number().positive(),
  outputPerMillionUsd: z.number().positive(),
  ocrPerThousandUsd: z.number().positive(),
  webPerThousandUsd: z.number().positive(),
  embeddingPerMillionUsd: z.number().nonnegative(),
  inrPerUsd: z.number().positive(),
  headroom: z.number().min(1.1).max(3)
}).strict();
export type CaseRates = z.infer<typeof caseRatesSchema>;

const providersSchema = z.object({
  CASE_OCR_ENDPOINT: httpsEndpoint,
  CASE_OCR_API_KEY: z.string().min(10),
  CASE_REASONING_DEPLOYMENT: z.string().min(1).max(150),
  AZURE_OPENAI_ENDPOINT: httpsEndpoint,
  AZURE_OPENAI_API_KEY: z.string().min(10),
  AZURE_SEARCH_ENDPOINT: httpsEndpoint,
  AZURE_SEARCH_API_KEY: z.string().min(10),
  AZURE_SEARCH_INDEX: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/),
  AZURE_SEARCH_API_VERSION: z.string().default("2026-08-01-preview"),
  CASE_ENFORCE_BUDGETS: z.enum(["true", "false"]).default("false")
});
const budgetsSchema = z.object({
  CASE_DAILY_ALLOWANCE_INR: z.coerce.number().min(5).max(10000),
  CASE_USER_DAILY_ALLOWANCE_INR: z.coerce.number().min(5).max(1000)
});
const ocrCredentialsSchema = providersSchema.pick({ CASE_OCR_ENDPOINT: true, CASE_OCR_API_KEY: true });
export type CaseOcrCredentials = z.infer<typeof ocrCredentialsSchema>;
export function getCaseOcrCredentials(): CaseOcrCredentials {
  const parsed = ocrCredentialsSchema.safeParse(process.env);
  if (!parsed.success) throw new Error("Case OCR cleanup credentials are not configured.");
  return parsed.data;
}
export function getCaseProviders() {
  const value = providersSchema.safeParse(process.env);
  if (!value.success) throw new Error("Case processing providers are not configured.");
  const enforced = value.data.CASE_ENFORCE_BUDGETS === "true";
  const budgets = enforced ? budgetsSchema.parse(process.env) : undefined;
  let raw: unknown;
  if (process.env.CASE_RATE_SNAPSHOT) {
    try { raw = JSON.parse(process.env.CASE_RATE_SNAPSHOT); }
    catch {
      if (enforced) throw new Error("An approved case rate snapshot is required.");
      console.warn("Case pricing is unavailable: monetary budget enforcement is disabled.");
    }
  }
  const rates = caseRatesSchema.safeParse(raw);
  const currentRates = rates.success && Date.parse(rates.data.validUntil) > Date.now() ? rates.data : undefined;
  if (enforced && !currentRates) {
    throw new Error("The approved case rate snapshot is missing, invalid or expired.");
  }
  if (!enforced && raw !== undefined && !currentRates) console.warn("Case pricing is invalid or expired: monetary budget enforcement is disabled.");
  return { ...value.data, CASE_DAILY_ALLOWANCE_INR: budgets?.CASE_DAILY_ALLOWANCE_INR,
    CASE_USER_DAILY_ALLOWANCE_INR: budgets?.CASE_USER_DAILY_ALLOWANCE_INR, rates: currentRates };
}
export type CaseProviders = ReturnType<typeof getCaseProviders>;
export const caseStorageNames = {
  table: "plutocases", container: "pluto-private-cases", queue: "pluto-case-jobs"
} as const;
