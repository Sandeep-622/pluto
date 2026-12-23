"use client";

import { useEffect, useState } from "react";
import { CaseApiError, readCase } from "@/lib/cases-api";
import type { CaseView } from "@/lib/cases-contract";
import { documentAnswerSection } from "./case-report";
import { Answer } from "./answer";
import { MedeulaMark } from "./icon";
import "./document-chat.css";

const activeStatuses = new Set(["ocr", "planning", "research", "synthesis"]);
export function DocumentMessage({ token, caseId, includeWeb, uploading, statusRefresh, onDeleted, onProcessingChange }: {
  token: string; caseId: string; includeWeb: boolean; uploading: boolean; statusRefresh: number;
  onDeleted: (ids: string[]) => void; onProcessingChange: (id: string, processing: boolean) => void;
}) {
  const [state, setState] = useState<{ token: string; caseId: string; view?: CaseView; error?: string }>();
  const [refresh, setRefresh] = useState(0);
  const view = state?.token === token && state.caseId === caseId ? state.view : undefined;
  const error = state?.token === token && state.caseId === caseId ? state.error : undefined;
  useEffect(() => () => onProcessingChange(caseId, false), [token, caseId, onProcessingChange]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let loading = false;
    const load = async () => {
      if (controller.signal.aborted || loading || document.hidden) return;
      clearTimeout(timer);
      loading = true;
      try {
        const next = await readCase(token, caseId, {}, controller.signal);
        if (controller.signal.aborted) return;
        setState({ token, caseId, view: next });
        onProcessingChange(caseId, next.summary.extractedTextOnly === true && (uploading || activeStatuses.has(next.summary.status)));
        if (next.summary.extractedTextOnly && (uploading || activeStatuses.has(next.summary.status))) {
          timer = setTimeout(() => void load(), 2000);
        } else {
          timer = setTimeout(() => void load(), Math.max(1000, Math.min(next.summary.expiresAt - Date.now(), 2_147_483_647)));
        }
      } catch (failure) {
        if (controller.signal.aborted) return;
        setState({ token, caseId, error: failure instanceof Error ? failure.message : "The document answer could not be loaded." });
        if (failure instanceof CaseApiError && failure.status === 404) onDeleted([caseId]);
      } finally { loading = false; }
    };
    const visible = () => { if (!document.hidden) void load(); };
    void load();
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      controller.abort(); clearTimeout(timer);
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [token, caseId, uploading, statusRefresh, onDeleted, onProcessingChange, refresh]);
  if (error) return <div className="request-error" role="alert">{error}<button type="button" onClick={() => setRefresh((value) => value + 1)}>Reload document status</button></div>;
  if (!view) return <p role="status">Loading document answer...</p>;
  if (!view.summary.extractedTextOnly) return <div className="user-message">
    <p>Case analysis. Current permission is required; deleted, expired or withdrawn cases are unavailable.</p>
    <a href={`/cases/?caseId=${encodeURIComponent(caseId)}`}>Open case</a>
  </div>;
  const report = view.reports.at(-1);
  const section = report && documentAnswerSection(report);
  const processing = uploading || activeStatuses.has(view.summary.status);
  return <>
    <div className="user-message">
      <div className="user-label">YOU<span>{includeWeb ? "Books + web" : "Book only"}</span></div>
      <p>{view.question ?? report?.question}</p>
    </div>
    {section ? <Answer sections={[section]} includeWeb={includeWeb} loading={false} /> : <div className="assistant-answer">
      <div className="answer-byline"><MedeulaMark small /><strong>Medeula</strong><span className="mode-badge">{includeWeb ? "Books + web" : "Book only"}</span></div>
      <p className={processing ? "thinking" : "section-notice"} role="status">{processing
          ? uploading || view.summary.status === "ocr" ? "Reading your document..." : "Finding supporting sources..."
          : view.summary.status === "draft" ? "The upload has not completed. No automatic retry will be made."
          : view.summary.status === "cancelled" ? "Response stopped."
          : view.summary.notice || "I couldn't complete this answer."}</p>
    </div>}
  </>;
}
