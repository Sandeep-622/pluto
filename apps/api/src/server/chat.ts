import type { ChatEvent, ChatRequest } from "../../../../packages/shared/src/contract";
import { getConfig } from "./config";
import { retrieveBooks } from "./search";
import { streamCombinedModel, streamModel } from "./openai";
import type { VisualCandidate } from "./book-supplements";
import type { Evidence } from "./evidence";

export function withBookVisuals(emit: (event: ChatEvent) => void, section: "books" | "combined", evidence: Evidence[], candidates: VisualCandidate[] = [], notice?: string) {
  const visuals = candidates.slice(0, 3).map((visual, index) => ({ ...visual, sourceId: `B${evidence.length + index + 1}` }));
  const sources = visuals.map((visual) => ({
    kind: "books" as const, id: visual.sourceId, title: visual.title,
    physicalPage: visual.physicalPage, sourceSha256: visual.sourceSha256
  }));
  const decorate = (event: ChatEvent) => {
    if (event.type !== "sources" || event.section !== section || (!visuals.length && !notice)) { emit(event); return; }
    emit({ ...event, sources: [...event.sources, ...sources], bookVisuals: visuals, bookVisualNotice: notice,
      ...(event.images ? { images: event.images.slice(0, 3 - visuals.length) } : {}) });
  };
  if (visuals.length || notice) decorate({ type: "sources", section, sources: [] });
  return decorate;
}

export type ChatMetrics = {
  bookHits: number;
  inputTokens: number;
  outputTokens: number;
};

export async function runChat(
  request: ChatRequest,
  emit: (event: ChatEvent) => void,
  signal: AbortSignal,
  onMetrics?: (metrics: Partial<ChatMetrics>) => void
) {
  const config = getConfig();
  let inputTokens = 0;
  let outputTokens = 0;
  const addUsage = (usage: { inputTokens: number; outputTokens: number }) => {
    inputTokens += usage.inputTokens;
    outputTokens += usage.outputTokens;
    onMetrics?.({ inputTokens, outputTokens });
  };
  const retrieval = retrieveBooks(request, signal, addUsage).then(
    (result) => {
      onMetrics?.({ bookHits: result.evidence.length });
      return { ok: true as const, ...result };
    },
    (error: unknown) => ({ ok: false as const, error })
  );
  if (request.includeWeb && request.answerFormat === "combined") {
    emit({ type: "start", section: "combined" });
    const webController = new AbortController();
    const web = (async () => {
      try {
        if (config.ENABLE_WEB_SEARCH !== "true") throw new Error("Web search is disabled by the demo administrator.");
        const research = await streamModel(request, [], true, () => {}, AbortSignal.any([signal, webController.signal, AbortSignal.timeout(90000)]), addUsage);
        if (!research) throw new Error("No verified web research was returned.");
        return research;
      } catch (error) {
        if (!signal.aborted && !webController.signal.aborted) {
          console.error("Web research failed", { type: error instanceof Error ? error.name : "unknown" });
        }
        return undefined;
      }
    })();
    try {
      const result = await retrieval;
      signal.throwIfAborted();
      if (result.ok && result.plan.needsClarification) {
        emit({ type: "delta", section: "combined", text: result.plan.clarificationQuestion! });
        emit({ type: "section-done", section: "combined" });
        emit({ type: "done" });
        return;
      }
      const research = await web;
      signal.throwIfAborted();
      const evidence = result.ok ? result.evidence : [];
      const answerEmit = withBookVisuals(emit, "combined", evidence, result.ok ? result.bookVisuals : [], result.ok ? result.supplementNotice : undefined);
      const warnings: string[] = [];
      if (!result.ok) {
        console.error("Book retrieval failed", { type: result.error instanceof Error ? result.error.name : "unknown" });
        warnings.push("Book retrieval is unavailable. This answer uses verified web sources only.");
      } else if (evidence.length === 0) {
        warnings.push("No readable supporting book passages were found. This answer uses verified web sources only.");
      }
      if (!research) warnings.push("Web research is unavailable. This answer uses indexed book passages only.");
      if (!evidence.length && !research) {
        emit({ type: "error", section: "combined", message: "No verified book or web evidence could be obtained. Please retry; this is not evidence that the sources lack an answer." });
        emit({ type: "done" });
        return;
      }
      if (warnings.length) emit({ type: "notice", section: "combined", message: warnings.join("\n") });
      try {
        await streamCombinedModel(request, evidence, research, answerEmit, AbortSignal.any([signal, AbortSignal.timeout(90000)]), addUsage,
          result.ok ? result.plan : undefined, result.ok && Boolean(result.bookVisuals?.length));
        emit({ type: "section-done", section: "combined" });
      } catch (error) {
        if (signal.aborted) throw error;
        console.error("Combined answer failed", { type: error instanceof Error ? error.name : "unknown" });
        emit({ type: "error", section: "combined", message: "The combined answer could not be completed. Any partial answer is incomplete. Please retry." });
      }
      emit({ type: "done" });
      return;
    } finally {
      webController.abort();
      await web;
    }
  }
  if (request.includeWeb) {
    const planned = config.ENABLE_BOOK_VISUALS === "true" ? await retrieval : undefined;
    const reserved = planned?.ok ? Math.min(3, planned.bookVisuals?.length ?? 0) : 0;
    const webEmit = (event: ChatEvent) => emit(event.type === "sources" && event.images
      ? { ...event, images: event.images.slice(0, 3 - reserved) } : event);
    emit({ type: "start", section: "web" });
    try {
      if (config.ENABLE_WEB_SEARCH !== "true") throw new Error("Web search is disabled by the demo administrator.");
      await streamModel(request, [], true, webEmit, AbortSignal.any([signal, AbortSignal.timeout(90000)]), addUsage);
      emit({ type: "section-done", section: "web" });
    } catch (error) {
      if (signal.aborted) throw error;
      console.error("Web section failed", { type: error instanceof Error ? error.name : "unknown" });
      emit({ type: "error", section: "web", message: "Web research is unavailable or could not return verified citations. Any partial web text is unverified. You can still read the book section below." });
    }
  }
  signal.throwIfAborted();
  emit({ type: "start", section: "books" });
  let stage = "retrieval";
  try {
    const result = await retrieval;
    if (!result.ok) throw result.error;
    const answerEmit = withBookVisuals(emit, "books", result.evidence, result.bookVisuals, result.supplementNotice);
    if (result.plan.needsClarification) {
      emit({ type: "delta", section: "books", text: result.plan.clarificationQuestion! });
    } else if (result.evidence.length === 0) {
      emit({ type: "delta", section: "books", text: "I couldn't find readable supporting passages in the indexed books. Try a more specific book-related question. No answer has been filled in from general model knowledge." });
    } else {
      stage = "generation";
      await streamModel(request, result.evidence, false, answerEmit, AbortSignal.any([signal, AbortSignal.timeout(90000)]), addUsage,
        result.plan, Boolean(result.bookVisuals?.length));
    }
    emit({ type: "section-done", section: "books" });
  } catch (error) {
    if (signal.aborted) throw error;
    console.error("Book section failed", { stage, type: error instanceof Error ? error.name : "unknown" });
    emit({ type: "error", section: "books", message: "Query planning, book retrieval, or generation failed. Any partial answer is incomplete. Please retry; this is not evidence that the books lack an answer." });
  }
  emit({ type: "done" });
}
