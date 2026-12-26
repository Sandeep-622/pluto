"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { caseLimits, caseRedactionPreviewSchema, caseViewSchema, type CaseView, type OcrPage } from "@pluto/shared/cases-contract";
import { caseApiPath, caseFetch } from "@/lib/cases-api";
import { boundedBox, flattenRedactedSource, openRedactionSource, paintRedactions, type RedactionBox, type RedactionSource } from "@/lib/case-redaction";

export function CaseRedaction({ token, caseId, onSaved }: { token: string; caseId: string; onSaved: (view: CaseView) => void }) {
  const [pages, setPages] = useState<OcrPage[]>([]);
  const [page, setPage] = useState(1);
  const [boxes, setBoxes] = useState<Record<number, RedactionBox[]>>({});
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [ready, setReady] = useState(false);
  const [renderedKey, setRenderedKey] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null), source = useRef<RedactionSource | null>(null);
  const fileId = useRef(""), drag = useRef<{ x: number; y: number } | null>(null);
  const lifetime = useRef<AbortController | null>(null);
  const renderKey = `${page}:${JSON.stringify(boxes[page] ?? [])}`;
  const rendering = ready && renderedKey !== renderKey;
  useEffect(() => {
    const controller = new AbortController(); lifetime.current = controller;
    return () => { controller.abort(); void source.current?.close(); source.current = null; };
  }, [token, caseId]);
  useEffect(() => {
    if (!source.current || !canvas.current || !ready) return;
    const sourceDocument = source.current, target = canvas.current;
    const scratch = document.createElement("canvas");
    let cancelled = false;
    void sourceDocument.render(page, scratch).then(() => {
      if (cancelled) return;
      paintRedactions(scratch, boxes[page] ?? []);
      target.width = scratch.width; target.height = scratch.height;
      const context = target.getContext("2d");
      if (!context) throw new Error("Redaction canvas is unavailable.");
      context.drawImage(scratch, 0, 0);
      setRenderedKey(renderKey);
    }).catch(() => { if (!cancelled) setError("The page could not be rendered. Do not approve an unreadable source."); })
      .finally(() => { scratch.width = 0; scratch.height = 0; });
    return () => { cancelled = true; };
  }, [ready, page, boxes, renderKey]);
  const addBox = (box: RedactionBox) => {
    const clean = boundedBox(box);
    if (clean.width < .001 || clean.height < .001) return;
    setBoxes((old) => ({ ...old, [page]: [...(old[page] ?? []), clean] }));
    setChecked((old) => ({ ...old, [page]: false }));
  };
  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)) };
  };
  const select = async (file: File) => {
    setBusy(true); setError(""); setReady(false); setRenderedKey(""); setPages([]); setBoxes({}); setChecked({}); setPage(1);
    await source.current?.close(); source.current = null;
    fileId.current = crypto.randomUUID();
    try {
      if (file.size > caseLimits.bytes) throw new Error("Choose a JPEG, PNG or PDF up to 25 MB.");
      const signal = lifetime.current!.signal;
      const response = await caseFetch(token, caseApiPath(caseId, `redaction/${fileId.current}`), {
        method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: file, signal
      });
      const data: unknown = await response.json();
      const preview = caseRedactionPreviewSchema.parse(typeof data === "object" && data && "preview" in data ? data.preview : undefined);
      const opened = await openRedactionSource(file);
      if (signal.aborted) { await opened.close(); return; }
      if (opened.pages !== preview.file.pages || preview.pages.length !== opened.pages
        || new Set(preview.pages.map((item) => item.page)).size !== opened.pages
        || preview.pages.some((item) => item.page > opened.pages || item.fileId !== preview.file.id)) {
        await opened.close(); throw new Error("The source and OCR page counts differ. No source was saved.");
      }
      source.current = opened; setPages(preview.pages); setReady(true);
    } catch (failure) {
      if (!lifetime.current?.signal.aborted) setError(failure instanceof Error ? failure.message : "Original OCR failed. No automatic paid retry was made.");
    } finally { if (!lifetime.current?.signal.aborted) setBusy(false); }
  };
  const save = async () => {
    if (!source.current || pages.some((item) => !checked[item.page])) return;
    setBusy(true); setError("");
    try {
      const signal = lifetime.current!.signal;
      const redacted = await flattenRedactedSource(source.current, boxes);
      if (signal.aborted) return;
      const response = await caseFetch(token, `${caseApiPath(caseId, `files/${fileId.current}`)}?redactionConfirmed=true`, {
        method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: redacted, signal
      });
      const data = await response.json() as { case: unknown };
      if (signal.aborted) return;
      await source.current.close(); source.current = null;
      setReady(false); setPages([]); setBoxes({}); setChecked({});
      if (canvas.current) { canvas.current.width = 0; canvas.current.height = 0; }
      onSaved(caseViewSchema.parse(data.case));
    } catch (failure) {
      if (!lifetime.current?.signal.aborted) setError(failure instanceof Error ? failure.message : "The redacted source could not be saved.");
    } finally { if (!lifetime.current?.signal.aborted) setBusy(false); }
  };
  return <section className="case-redaction">
    <h3>Redact before saving</h3>
    <p>The original goes to Azure OCR for this preview, not application storage or the reasoning model. Inspect every page and mask names, IDs, contacts, addresses, signatures, precise dates and identifying codes. Handwriting/OCR can miss identifiers.</p>
    <p>Draw black rectangles on the page, or click recognized words with coordinates to mask them. No automatic anonymization is claimed. Unsaved originals and OCR live only in this tab; refresh/sign-out discards them. Flattening removes underlying text and metadata, not merely covers it.</p>
    <p>Both OCR passes count toward the estimated INR 5 allowance. Rendering is bounded to 8 megapixels per page; inspect small text for legibility. An unreadable or oversized copy must not be approved.</p>
    {error && <p role="alert">{error}</p>}
    <input aria-label="Upload case-sheet files" type="file" accept="image/jpeg,image/png,application/pdf" disabled={busy || ready}
      onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void select(file); }} />
    {busy && <p role="status">Processing this source; do not repeat the upload. No automatic paid retry.</p>}
    {ready && <>
      <label>Redaction page<select aria-label="Redaction page" value={page} disabled={busy || rendering} onChange={(event) => setPage(Number(event.target.value))}>
        {pages.map((item) => <option value={item.page} key={item.id}>Page {item.page}</option>)}
      </select></label>
      <canvas ref={canvas} aria-label={`Redaction canvas page ${page}`} style={{ width: "100%", height: "auto", touchAction: "none", cursor: "crosshair" }}
        onPointerDown={(event) => { if (busy || rendering) return; drag.current = point(event); event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerUp={(event) => {
          if (!drag.current || busy || rendering) return;
          const end = point(event), start = drag.current; drag.current = null;
          addBox({ x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y) });
        }} onPointerCancel={() => { drag.current = null; }} />
      <button disabled={busy || rendering || !boxes[page]?.length} onClick={() => {
        setBoxes((old) => ({ ...old, [page]: (old[page] ?? []).slice(0, -1) })); setChecked((old) => ({ ...old, [page]: false }));
      }}>Undo last mask on this page</button>
      <details><summary>Temporary original OCR for page {page} — not saved</summary>
        <p className="case-ocr">{pages.find((item) => item.page === page)?.text}</p>
        {pages.find((item) => item.page === page)?.words.filter((word) => word.bounds).map((word, i) => <button key={i} disabled={busy || rendering}
          onClick={() => addBox(word.bounds!)}>{pages.find((item) => item.page === page)!.text.slice(word.start, word.start + word.length)}</button>)}
      </details>
      <label><input type="checkbox" checked={checked[page] ?? false} disabled={busy || rendering}
        onChange={(event) => setChecked((old) => ({ ...old, [page]: event.target.checked }))} />I inspected this entire redacted page: identifying details are masked and clinical text remains legible.</label>
      <button disabled={busy || rendering || pages.some((item) => !checked[item.page])} onClick={() => void save()}>Save reviewed redacted copy only</button>
    </>}
  </section>;
}
