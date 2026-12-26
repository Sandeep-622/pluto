import OpenAI from "openai";
import { z } from "zod";
import {
  caseLimits, caseModelOutputLimits, casePlanSchema, caseReportSchema, documentAnswerSchema,
  type CaseEvidence, type CasePlan, type CaseRevision, type CaseReport, type DocumentAnswer
} from "../../../../packages/shared/src/cases-contract";
import { casePlanningInstructions, caseReportInstructions, documentAnswerInstructions } from "../skills/case-analysis";
import { CaseError, requireCase, validateCasePlan, validateCaseReport, validateDocumentAnswer } from "./case-domain";
import type { CaseProviders } from "./case-config";

export type CaseModelUsage = { inputTokens: number; outputTokens: number };
export type CaseModelResult<T> = { value: T; usage: CaseModelUsage; warnings?: string[] };
export class CaseModelFailure extends CaseError {
  constructor(readonly usage: CaseModelUsage, readonly reason = "model-invalid", kind: CaseModelRequest["kind"] = "report", detail?: string) {
    super(502, "model-invalid", `${detail?.replace(/\.$/u, "") ?? `The model returned an incomplete, invalid or unsupported ${kind === "plan" ? "research plan" : kind}`} (${reason}). Reported token usage was retained; no automatic paid retry was made.`);
  }
}
export type CaseModelRequest = {
  kind: "plan" | "report" | "answer"; revision: CaseRevision; plan?: CasePlan;
  evidence?: CaseEvidence[]; question?: string;
  inputRemaining: number; outputRemaining: number;
};
export function caseModelPayload(request: CaseModelRequest, config: CaseProviders) {
  const planning = request.kind === "plan";
  const instructions = planning ? casePlanningInstructions : request.kind === "answer" ? documentAnswerInstructions : caseReportInstructions;
  requireCase(!planning || request.revision.spans.length > 0, 422, "plan-no-facts", "No document text is available to plan research. No model request was made.");
  const outputSchema = planning ? casePlanSchema.extend({
    factRefs: z.array(z.enum(request.revision.spans.map((span) => span.id))).min(1).max(60)
  }) : request.kind === "answer" ? documentAnswerSchema : caseReportSchema;
  const schema = z.toJSONSchema(outputSchema, { target: "draft-7", reused: "ref" });
  const input = JSON.stringify({
    caseText: request.revision.spans.map(({ id, text }) => ({ id, text })), humanReviewed: request.revision.confirmed,
    question: request.question ?? "",
    ocrUncertainty: {
      handwritten: request.revision.pages.some((page) => page.handwritten),
      lowConfidenceWords: request.revision.pages.reduce((n, page) => n + page.words.filter((word) => word.confidence < .85).length, 0)
    },
    ...(planning ? {} : {
      suppliedEvidence: request.evidence?.map(({ id, kind, title, text, populationScope, updatedAt, crawledAt, physicalPage, contentKind }) =>
        ({ id, kind, title, text, populationScope, updatedAt, crawledAt, physicalPage, contentKind })),
      missingInformation: request.plan?.missingInformation
    })
  });
  // UTF-8 bytes plus framing headroom intentionally over-reserve text tokens.
  const inputBound = Buffer.byteLength(instructions) + Buffer.byteLength(input) + Buffer.byteLength(JSON.stringify(schema)) + 1024;
  requireCase(inputBound <= request.inputRemaining, 422, "context-budget", "This case and its evidence do not fit the economical context allowance. Select a smaller scope or request a revised allowance; nothing was silently truncated.");
  const output = Math.min(request.outputRemaining, caseModelOutputLimits[request.kind]);
  requireCase(output >= (planning ? 800 : 2400), 422, "output-budget", "Not enough reasoning/output allowance remains for a complete report.");
  return {
    inputBound,
    params: {
      model: config.CASE_REASONING_DEPLOYMENT, store: false as const,
      max_output_tokens: output, reasoning: { effort: "low" as const },
      instructions, input,
      text: {
        format: {
          type: "json_schema" as const,
          name: planning ? "case_plan_v1" : request.kind === "answer" ? "document_answer_v1" : "case_report_v1",
          strict: true,
          schema
        }
      }
    }
  };
}
export async function runCaseModel(request: CaseModelRequest, config: CaseProviders, signal: AbortSignal): Promise<CaseModelResult<CasePlan | CaseReport | DocumentAnswer>> {
  const { params } = caseModelPayload(request, config);
  const client = new OpenAI({
    baseURL: `${config.AZURE_OPENAI_ENDPOINT.replace(/\/$/u, "")}/openai/v1/`,
    apiKey: config.AZURE_OPENAI_API_KEY, maxRetries: 0, timeout: 75_000
  });
  const response = await client.responses.create(params, { signal }).catch((error: unknown) => {
    if (error instanceof OpenAI.APIError && error.status === 400 && error.code === "invalid_json_schema") {
      throw new CaseError(502, "model-schema-rejected", "The model provider rejected the structured answer schema before generation. No answer was saved and no automatic retry was made.");
    }
    throw error;
  });
  requireCase(response.usage, 502, "model-usage", "The model response had no usable usage receipt. Reconcile this attempted operation before a paid rerun.");
  const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
  try {
    requireCase(response.status === "completed" && response.output_text?.trim()
      && usage.inputTokens <= request.inputRemaining && usage.outputTokens <= request.outputRemaining
      && usage.inputTokens <= caseLimits.inputTokens && usage.outputTokens <= caseLimits.outputTokens,
    502, "model-incomplete", "Incomplete model response.");
    const raw: unknown = JSON.parse(response.output_text);
    if (request.kind === "answer") return { ...validateDocumentAnswer(raw, request.revision, request.evidence ?? []), usage };
    const value = request.kind === "plan" ? validateCasePlan(raw, request.revision)
      : validateCaseReport(raw, request.revision, request.evidence ?? []);
    return { value, usage };
  } catch (error) {
    throw new CaseModelFailure(usage, error instanceof CaseError ? error.code
      : error instanceof z.ZodError ? "model-schema" : error instanceof SyntaxError ? "model-json" : "model-invalid", request.kind,
    error instanceof CaseError && (error.code === "plan-unknown-refs" || error.code === "unsupported-answer") ? error.message : undefined);
  }
}
