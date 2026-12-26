"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import "./case-workspace.css";
import {
  caseDisplayName, caseLimits, caseViewSchema, type CaseView, type CaseSummary, type OcrPage
} from "@pluto/shared/cases-contract";
import {
  CaseApiError, caseApiPath, caseCapabilities, caseFetch, listCases, mutateCase, readCase,
  type CaseClientScope
} from "@/lib/cases-api";
import { authStorageKey, restoreAuthSession, isAuthSessionValid, type AuthSession } from "@/lib/auth";
import { CaseRedaction } from "./case-redaction";
import { CaseReportView } from "./case-report";

const privateScope: CaseClientScope = {};
function OcrText({ page }: { page: OcrPage }) {
  const nodes: ReactNode[] = [];
  let end = 0;
  for (const [i, word] of [...page.words].sort((a, b) => a.start - b.start).entries()) {
    if (word.start < end) continue;
    nodes.push(page.text.slice(end, word.start), <mark key={i} data-uncertain={word.confidence < 0.85}>{page.text.slice(word.start, word.start + word.length)}</mark>);
    end = word.start + word.length;
  }
  nodes.push(page.text.slice(end));
  return <p className="case-ocr">{nodes}</p>;
}
function SourcePreview({ token, caseId, fileId, mime, scope }: {
  token: string; caseId: string; fileId: string; mime: string; scope: CaseClientScope;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    let objectUrl = "";
    caseFetch(token, caseApiPath(caseId, `files/${fileId}`, scope), { signal: abort.signal })
      .then((r) => r.blob()).then((blob) => {
        if (abort.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob); setUrl(objectUrl);
      }).catch((failure: unknown) => {
        if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : "The source could not be loaded.");
      });
    return () => { abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [token, caseId, fileId, mime, scope]);
  return <div className="case-preview">
    {error && <p role="alert">{error}</p>}
    {!url && !error && <p>Loading private source...</p>}
    {url && (mime === "application/pdf"
      ? <iframe title="Private case PDF source" src={url} referrerPolicy="no-referrer" />
      // Private sources are authenticated blobs, not public image URLs.
      // eslint-disable-next-line @next/next/no-img-element
      : <img alt="Saved case-sheet copy: verify the OCR against this source" src={url} />)}
  </div>;
}
export function CaseWorkspace({ token, reviewer = false, groupId, conversationId, initialCaseId }: { token: string; reviewer?: boolean; groupId?: string; conversationId?: string; initialCaseId?: string }) {
  const scope = useMemo<CaseClientScope>(() => reviewer ? { review: true } : groupId ? { groupId } : {}, [reviewer, groupId]);
  const [caps, setCaps] = useState<{ enabled: boolean; reviewer: boolean }>();
  const [items, setItems] = useState<CaseSummary[]>([]);
  const [view, setView] = useState<CaseView>();
  const [selectedId, setSelectedId] = useState(initialCaseId ?? "");
  const [privateMode, setPrivateMode] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState<string>();
  const [approved, setApproved] = useState(false);
  const [question, setQuestion] = useState("");
  const [attested, setAttested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [label, setLabel] = useState<"useful" | "ocr-issue" | "unsupported" | "unsafe" | "incomplete">("useful");
  const [reportId, setReportId] = useState("");
  const [permissionLost, setPermissionLost] = useState(false);
  const clearInputs = useCallback(() => {
    setEdits({}); setChecked({}); setQuery(undefined); setApproved(false);
    setQuestion(""); setNote(""); setReportId(""); setLabel("useful");
  }, []);
  const activeScope = privateMode ? privateScope : scope;
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => { lifetime.current = new AbortController(); return () => lifetime.current?.abort(); }, []);
  const refreshList = useCallback(async (signal?: AbortSignal, target = activeScope) => {
    setItems(await listCases(token, target, signal));
  }, [token, activeScope]);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([caseCapabilities(token, controller.signal), listCases(token, activeScope, controller.signal)])
      .then(([capabilities, cases]) => { if (!controller.signal.aborted) { setCaps(capabilities); setItems(cases); } })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Cases could not be loaded."); });
    return () => controller.abort();
  }, [token, activeScope]);
  const acceptView = useCallback((value: CaseView) => {
    setView(value); setSelectedId(value.summary.id);
  }, []);
  useEffect(() => {
    if (!selectedId) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let runs = 0;
    const update = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const next = await readCase(token, selectedId, activeScope, abort.signal);
        if (abort.signal.aborted) return;
        acceptView(next);
        if (["ocr", "planning", "research"].includes(next.summary.status) && ++runs < 180) timer = setTimeout(() => void update(), 3000);
      } catch (failure) {
        if (abort.signal.aborted) return;
        setView(undefined);
        if (failure instanceof CaseApiError && [401, 403, 404].includes(failure.status)) {
          setPermissionLost(true); setSelectedId(""); clearInputs();
        }
        setError(failure instanceof Error ? failure.message : "The case could not be refreshed.");
      }
    };
    void update();
    const visible = () => { if (timer) clearTimeout(timer); void update(); };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", visible);
    return () => { abort.abort(); if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", visible); window.removeEventListener("focus", visible); };
  }, [token, selectedId, activeScope, acceptView, clearInputs, view?.summary.status]);
  const act = async (operation: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await operation(); }
    catch (failure) {
      if (lifetime.current?.signal.aborted) return;
      if (failure instanceof CaseApiError && [401, 403, 404].includes(failure.status)) { setPermissionLost(true); setView(undefined); setSelectedId(""); clearInputs(); }
      setError(failure instanceof Error ? failure.message : "The case operation failed.");
    } finally { if (!lifetime.current?.signal.aborted) setBusy(false); }
  };
  const mutate = async (action: string, input: unknown) => {
    if (!view) return;
    const next = await mutateCase(token, view.summary.id, action, input, lifetime.current?.signal);
    if (lifetime.current?.signal.aborted) return;
    setApproved(false);
    if (action === "confirm") { setQuery(undefined); setChecked({}); }
    setPrivateMode(true); acceptView(next); await refreshList(lifetime.current?.signal);
  };
  const pick = (item: CaseSummary) => {
    setView(undefined); clearInputs();
    setError(""); setPermissionLost(false); setSelectedId(item.id);
  };
  const owner = view?.summary.isOwner && !reviewer && (privateMode || !groupId);
  const working = view && ["ocr", "planning", "research"].includes(view.summary.status);
  const report = view?.reports.find((r) => r.id === reportId) ?? view?.reports.at(-1);
  const actualSourceScope = activeScope;
  return <main className="case-workspace">
    <header><Link href="/">Back to Medeula</Link><h1>{reviewer ? "Consented developer review" : groupId && !privateMode ? "Group cases" : "My cases"}</h1>
      {!reviewer && <Link href="/review/">Developer review</Link>}
      {groupId && <Link href="/cases/">My private cases</Link>}
      {groupId && !reviewer && <button disabled={busy} onClick={() => {
        setView(undefined); setSelectedId(""); clearInputs(); setError(""); setPermissionLost(false);
        setPrivateMode((current) => !current);
      }}>{privateMode ? "View shared group cases" : "Choose my private case to publish to this group"}</button>}
      <button onClick={() => { localStorage.removeItem(authStorageKey); window.dispatchEvent(new Event("storage")); }}>Sign out</button>
    </header>
    <p className="case-warning">Clinical education and decision support. Originals may go to Azure OCR for redaction assistance. Only your reviewed redacted copies may be saved or analyzed. This reads case-sheet text, not diagnostic images or ECG waveforms. Saved redacted cases expire 30 days from creation; earlier deletion is available.</p>
    <p>Uploads, OCR, reports and follow-ups are kept outside ordinary chat/browser history. Already viewed or downloaded material cannot be recalled. Provider retention and storage recovery windows may outlast application deletion.</p>
    {error && <p role="alert" className="case-warning">{error}</p>}
    {permissionLost && <p>Access was lost. Private case content has been cleared from this view.</p>}
    <div className="case-toolbar">
      <button disabled={busy} onClick={() => void act(() => refreshList())}>Refresh case list</button>
      {!reviewer && caps?.enabled && <><label><input type="checkbox" checked={attested} onChange={(e) => setAttested(e.target.checked)} />I have permission and consent to send the original to Azure OCR, including its provider retention. I will review redaction before anything is saved or analyzed.</label>
        <button disabled={busy || !attested} onClick={() => void act(async () => {
          const created = await mutateCase(token, "", "", { requestId: crypto.randomUUID(), originalOcrConsent: true, lawfulUpload: true }, lifetime.current?.signal);
          if (lifetime.current?.signal.aborted) return;
          setPrivateMode(true); acceptView(created); clearInputs(); setPermissionLost(false);
          await refreshList(lifetime.current?.signal, privateScope);
        })}>New private case</button></>}
      {!reviewer && caps && !caps.enabled && <p>New document processing is paused. Existing authorized cases remain readable and deletable.</p>}
    </div>
    <nav aria-label="Retained cases" className="case-list">{items.map((item) => <button key={item.id} disabled={busy} onClick={() => pick(item)} aria-pressed={selectedId === item.id}>{caseDisplayName(item.id)} · {item.status}</button>)}</nav>
    {view && <section key={view.summary.id}>
      <h2>{caseDisplayName(view.summary.id)}</h2>
      <p role="status">Status: {view.summary.status}. Expires {new Date(view.summary.expiresAt).toLocaleString()}. {view.summary.notice}</p>
      {view.summary.isOwner && !reviewer && (conversationId || groupId && view.summary.groupIds.includes(groupId)) &&
        <button disabled={busy} onClick={() => void act(async () => {
          await mutate("reference", { conversationId: conversationId ?? groupId, requestId: crypto.randomUUID() });
          window.alert("A neutral link was saved in the conversation. No case text, images or report were copied.");
        })}>Add neutral case link to this conversation</button>}
      {groupId && !privateMode && view.summary.isOwner && <button disabled={busy} onClick={() => { setView(undefined); setPrivateMode(true); }}>Open my private case to edit or withdraw sharing</button>}
      {owner && groupId && <p>Your new draft is private until you explicitly publish it to the group below.</p>}
      {owner && !view.summary.extractedTextOnly && view.summary.status === "draft" && caps?.enabled && <section>
        <p>JPEG/PNG only for photos (convert HEIC first), up to five photos plus one PDF, ten pages combined, 25 MB total. PDF links, forms and active content are not supported.</p>
        {view.summary.requiresRedaction ? <CaseRedaction key={view.summary.id} token={token} caseId={view.summary.id} onSaved={(next) => {
          acceptView(next); void act(() => refreshList());
        }} /> : <>
        <input aria-label="Upload case-sheet files" type="file" accept="image/jpeg,image/png,application/pdf" multiple disabled={busy} onChange={(e) => {
          const files = Array.from(e.target.files ?? []); e.target.value = "";
          void act(async () => {
            if (files.reduce((n, f) => n + f.size, 0) > caseLimits.bytes) throw new Error("Choose at most 25 MB total.");
            for (const file of files) {
              const response = await caseFetch(token, caseApiPath(view.summary.id, `files/${crypto.randomUUID()}`), {
                method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: file, signal: lifetime.current?.signal
              });
              const next = await response.json() as { case: unknown };
              acceptView(caseViewSchema.parse(next.case));
            }
            await refreshList(lifetime.current?.signal);
          });
        }} />
        </>}
        <button disabled={busy || !view.files.length} onClick={() => void act(() => mutate("ocr", { requestId: crypto.randomUUID() }))}>Start OCR (Azure charges apply)</button>
      </section>}
      {view.summary.extractedTextOnly ? <p>The original document was not retained. Extracted text is unreviewed and this document chat cannot be shared.</p> : <details open><summary>Private source files ({view.files.length})</summary>{view.files.map((file, i) => <details key={file.id}><summary>Source {i + 1} · {file.kind} · {file.pages} page(s)</summary>
        <SourcePreview key={`${view.summary.id}-${file.id}-${privateMode}`} token={token} caseId={view.summary.id} fileId={file.id} mime={file.mime} scope={actualSourceScope} />
      </details>)}</details>}
      {reviewer && view.ocr.length > 0 && <section><h3>Saved-copy OCR versus confirmed text</h3>
        {view.ocr.map((page, i) => <section key={page.id}><h4>Page {i + 1}</h4>
          <strong>Original OCR; uncertain words highlighted</strong><OcrText page={page} />
          <strong>Uploader-confirmed text</strong><p className="case-ocr">{view.revision?.pages.find((p) => p.id === page.id)?.text}</p>
        </section>)}
      </section>}
      {owner && !view.summary.extractedTextOnly && !working && view.ocr.length > 0 && caps?.enabled && <section>
        <h3>Review every OCR page against its source</h3>
        <p>Check decimals, units, negations, drug names and lab-row associations. High confidence is not clinical certainty. Mark unreadable content as unknown, never guess. Remove identifiers before confirmation.</p>
        {view.ocr.map((page, i) => <section key={page.id}>
          <h4>Page {i + 1}{page.handwritten ? " · handwriting detected" : ""}</h4>
          <details><summary>Original OCR; uncertain words highlighted</summary><OcrText page={page} /></details>
          <textarea aria-label={`Corrected OCR page ${i + 1}`} maxLength={caseLimits.textCharacters} rows={8}
            value={edits[page.id] ?? view.revision?.pages.find((p) => p.id === page.id)?.text ?? page.text}
            onChange={(e) => { setEdits((old) => ({ ...old, [page.id]: e.target.value })); setChecked((old) => ({ ...old, [page.id]: false })); }} />
          <label><input type="checkbox" checked={checked[page.id] ?? false} onChange={(e) => setChecked((old) => ({ ...old, [page.id]: e.target.checked }))} />I checked this entire page against the source, including numbers, units and negations.</label>
        </section>)}
        <button disabled={busy || view.ocr.some((p) => !checked[p.id])} onClick={() => void act(() => mutate("confirm", {
          requestId: crypto.randomUUID(), checkedAllPages: true,
          pages: view.ocr.map((p) => ({ id: p.id, text: edits[p.id] ?? view.revision?.pages.find((r) => r.id === p.id)?.text ?? p.text }))
        }))}>Confirm all pages and plan research (Azure charges apply)</button>
      </section>}
      {view.plan && owner && !view.summary.extractedTextOnly && !working && caps?.enabled && <section>
        <h3>Approve the web-research query</h3>
        <p>Only this query is supplied to the isolated search model, not your case narrative, follow-up or book passages. The model may reformulate it when searching the approved medical sites. Remove names, IDs, contacts, addresses and precise encounter dates. Automated identifier checks are not a guarantee of anonymization.</p>
        <p>One search-tool invocation is allowed, but the provider may bill multiple searches. Missing usage or more than one billable search stops report generation without an automatic retry; any submitted work may already be charged. Planning, web research and reporting share the 32K input / 8K output allowance. These technical limits are not a monetary spending cap.</p>
        <label>Generic medical search<input maxLength={300} value={query ?? view.plan.webQuery} onChange={(e) => { setQuery(e.target.value); setApproved(false); }} /></label>
        <label>Optional private follow-up<textarea maxLength={1500} value={question} onChange={(e) => setQuestion(e.target.value)} /></label>
        <label><input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} />I approve this de-identified query and the disclosed search behavior.</label>
        <button disabled={busy || !approved || !(query ?? view.plan.webQuery).trim()} onClick={() => void act(() => mutate("analyze", { requestId: crypto.randomUUID(), approved: true, query: query ?? view.plan!.webQuery, question }))}>Analyze using books + isolated web research (Azure charges apply)</button>
      </section>}
      {working && owner && <button disabled={busy} onClick={() => void act(() => mutate("cancel", {}))}>Stop further processing</button>}
      {view.reports.length > 0 && <><label>Saved report revision<select value={report?.id ?? ""} onChange={(e) => setReportId(e.target.value)}>{view.reports.map((r, i) => <option value={r.id} key={r.id}>Report {i + 1} · {new Date(r.createdAt).toLocaleString()}</option>)}</select></label>
        {report && <CaseReportView saved={report} view={view} />}</>}
      {owner && !view.summary.extractedTextOnly && view.reports.length > 0 && <section><h3>Sharing is explicit</h3>
        <p>Publishing includes the source files, confirmed text and reports for the current confirmed revision. Later private edits and follow-ups are not automatically published.</p>
        {groupId && <button disabled={busy} onClick={() => {
          if (!window.confirm("Publish these source files, confirmed text and reports to ALL current and FUTURE members while they remain in this group? People may retain screenshots.")) return;
          void act(() => mutate("share", { scope: "group", groupId, enabled: true, futureMembersAcknowledged: true }));
        }}>Publish current revision to this group</button>}
        {view.summary.groupIds.map((id) => <button key={id} disabled={busy} onClick={() => void act(() => mutate("share", { scope: "group", groupId: id, enabled: false, futureMembersAcknowledged: true }))}>Withdraw group {id.slice(0, 8)} access</button>)}
        <button disabled={busy} onClick={() => {
          const enabled = !view.summary.reviewShared;
          if (enabled && !window.confirm("Share these de-identified source files, confirmed OCR and current-revision reports with server-authorized developer reviewers? This is separate from group sharing and does not consent to training.")) return;
          void act(() => mutate("share", { scope: "review", enabled, deidentified: true }));
        }}>{view.summary.reviewShared ? "Withdraw developer review consent" : "Opt in to developer review"}</button>
      </section>}
      {reviewer && report && <section><h3>Revision-bound quality feedback</h3>
        <label>Quality label<select value={label} onChange={(e) => setLabel(e.target.value as typeof label)}>{["useful", "ocr-issue", "unsupported", "unsafe", "incomplete"].map((s) => <option key={s}>{s}</option>)}</select></label>
        <textarea aria-label="Developer review note" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        <button disabled={busy || !note.trim()} onClick={() => void act(async () => {
          const next = await mutateCase(token, view.summary.id, "notes", { reportId: report.id, label, note }, lifetime.current?.signal);
          acceptView(next); setNote("");
        })}>Save note without changing the report</button>
        <ul>{view.notes.filter((n) => n.reportId === report.id).map((n) => <li key={n.id}>{n.label}: {n.note}</li>)}</ul>
      </section>}
      {owner && <button className="case-delete" disabled={busy} onClick={() => {
        if (!window.confirm("Delete this case, its source files, OCR, reports, case follow-ups, neutral chat cards and sharing grants now? Provider cleanup may require reconciliation.")) return;
        void act(async () => {
          await caseFetch(token, caseApiPath(view.summary.id), { method: "DELETE", signal: lifetime.current?.signal });
          setView(undefined); setSelectedId(""); clearInputs();
          await refreshList(lifetime.current?.signal);
        });
      }}>Delete this case early</button>}
    </section>}
  </main>;
}

function subscribeSession(listener: () => void) {
  const timer = setInterval(listener, 15000);
  window.addEventListener("storage", listener); window.addEventListener("focus", listener);
  return () => { clearInterval(timer); window.removeEventListener("storage", listener); window.removeEventListener("focus", listener); };
}
function authSnapshot() {
  try {
    const raw = localStorage.getItem(authStorageKey) ?? "";
    return isAuthSessionValid(restoreAuthSession(raw)) ? raw : "";
  } catch { return ""; }
}
function subscribeLocation(listener: () => void) {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}
export function CasePortal({ reviewer = false }: { reviewer?: boolean }) {
  const raw = useSyncExternalStore(subscribeSession, authSnapshot, () => "");
  const location = useSyncExternalStore(subscribeLocation, () => window.location.search, () => "");
  const auth: AuthSession | null = restoreAuthSession(raw);
  const groupId = new URLSearchParams(location).get("groupId") ?? undefined;
  const conversationId = new URLSearchParams(location).get("conversationId") ?? undefined;
  const initialCaseId = new URLSearchParams(location).get("caseId") ?? undefined;
  if (!auth) return <main className="case-workspace"><h1>Sign in to Medeula first</h1><Link href="/">Return to sign in</Link></main>;
  return <CaseWorkspace key={`${auth.token}-${location}`} token={auth.token} groupId={groupId} conversationId={conversationId} initialCaseId={initialCaseId} reviewer={reviewer} />;
}
