"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import type { Root } from "mdast";
import type { Node as UnistNode, Parent } from "unist";
import { bookVisualSchema, feedbackReasonOptions, safeUrl, webImageSchema, type AnswerSection, type BookVisual, type FeedbackReason, type FeedbackValue, type Source, type WebImage } from "@pluto/shared/contract";
import { apiUrl } from "@pluto/shared/api";
import { Icon, MedeulaMark } from "./icon";

export function Answer({
  sections,
  includeWeb,
  loading,
  feedback,
  reason,
  authToken,
  onFeedback,
  onReason,
  onCitationClick
}: {
  sections: AnswerSection[];
  includeWeb: boolean;
  loading: boolean;
  feedback?: FeedbackValue;
  reason?: FeedbackReason;
  authToken?: string;
  onFeedback?: (value: FeedbackValue) => void;
  onReason?: (reason: FeedbackReason) => void;
  onCitationClick?: () => void;
}) {
  return <div className="assistant-answer">
    <div className="answer-byline"><MedeulaMark small /><strong>Medeula</strong>{!includeWeb && <span className="mode-badge">Books</span>}</div>
    {sections.length === 0 && loading && <p className="thinking" role="status">Finding supporting sources<span className="dots">...</span></p>}
    {boundedVisualSections(sections).map((section) => <Section key={section.kind} section={section} authToken={authToken} includeWeb={includeWeb} onCitationClick={onCitationClick} />)}
    {!loading && sections.length > 0 && onFeedback && <div className="feedback-bar" aria-label="Answer feedback">
      <button type="button" className={`feedback-btn ${feedback === "helpful" ? "active helpful" : ""}`} aria-pressed={feedback === "helpful"} onClick={() => onFeedback("helpful")}><Icon name="thumbUp" size={14}/>Helpful</button>
      <button type="button" className={`feedback-btn ${feedback === "not_helpful" ? "active not-helpful" : ""}`} aria-pressed={feedback === "not_helpful"} onClick={() => onFeedback("not_helpful")}><Icon name="thumbDown" size={14}/>Not helpful</button>
      {feedback && <span className="feedback-thanks">Thanks for the feedback.</span>}
    </div>}
    {!loading && feedback === "not_helpful" && onReason && <div className="reason-chips" role="group" aria-label="Why was this not helpful?">
      <span>What went wrong?</span>
      {feedbackReasonOptions.map((option) => <button key={option.value} type="button" className="reason-chip" aria-pressed={reason === option.value} onClick={() => onReason(option.value)}>{option.label}</button>)}
    </div>}
  </div>;
}

export function boundedVisualSections(sections: AnswerSection[]): AnswerSection[] {
  let remaining = 3;
  const books = sections.map((section) => {
    const visuals = (section.bookVisuals ?? []).flatMap((visual) => {
      const parsed = bookVisualSchema.safeParse(visual);
      return parsed.success ? [parsed.data] : [];
    }).slice(0, remaining);
    remaining -= visuals.length;
    return visuals;
  });
  return sections.map((section, index) => {
    const images = (section.images ?? []).slice(0, remaining);
    remaining -= images.length;
    return { ...section, bookVisuals: books[index], images };
  });
}

type SectionLinkContextValue = {
  sources: Map<string, Source>;
  allowedLinks: Set<string>;
  onCitationClick?: () => void;
};

const SectionLinkContext = createContext<SectionLinkContextValue>({
  sources: new Map(),
  allowedLinks: new Set()
});

function MarkdownLink({ href, children }: { href?: string; children?: ReactNode }) {
  const { sources, allowedLinks, onCitationClick } = useContext(SectionLinkContext);
  const id = href?.match(/^#citation-([BW][1-9]\d*)$/)?.[1];
  const source = id ? sources.get(id) : undefined;
  if (source) return <Citation source={source} onCitationClick={onCitationClick} />;
  if (id) return <>{children}</>;
  const url = href ? safeUrl(href) : undefined;
  return url && allowedLinks.has(url) ? <a href={url} target="_blank" rel="noopener noreferrer" onClick={onCitationClick}>{children}</a> : <span>{children}</span>;
}

function MarkdownImage() {
  return null;
}

const REMARK_PLUGINS = [citationPlugin];
const MARKDOWN_COMPONENTS = { a: MarkdownLink, img: MarkdownImage };

function Section({ section, includeWeb, authToken, onCitationClick }: { section: AnswerSection; includeWeb: boolean; authToken?: string; onCitationClick?: () => void }) {
  const allowedLinks = useMemo(() => new Set(section.sources.flatMap((source) => source.kind === "web" ? [source.url] : [])), [section.sources]);
  const sources = useMemo(() => new Map(section.sources.map((source) => [source.id, source])), [section.sources]);
  const linkContext = useMemo(() => ({ sources, allowedLinks, onCitationClick }), [sources, allowedLinks, onCitationClick]);
  const mentioned = new Set([...section.text.matchAll(/\[([BW][1-9]\d*)\]/g)].map((match) => match[1]));
  const additional = section.sources.filter((source) => !mentioned.has(source.id) && !(source.kind === "web" && section.text.includes(source.url)));
  const combined = section.kind === "combined";
  return <section className="answer-section" aria-label={combined ? "Answer" : section.kind === "web" ? "Web findings" : "From the books"}>
    {!combined && ((includeWeb || section.kind === "web") ? <h2 className="section-label"><Icon name={section.kind === "web" ? "globe" : "book"} size={16} />{section.kind === "web" ? "Web findings" : "From the books"}</h2> : <h2 className="sr-only">From the books</h2>)}
    {!section.text && section.status === "loading" && <p className="thinking" role="status">{section.kind === "web" ? "Searching the web" : includeWeb ? "Exploring my clinical insights" : "Researching from your books"}<span className="dots">...</span></p>}
    {combined && section.notice && <p className={`section-notice ${section.status === "error" ? "error" : ""}`} role="status">{section.notice}</p>}
    <div className={`prose ${section.status === "error" ? "unverified" : ""}`}>
      <SectionLinkContext.Provider value={linkContext}>
        <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={MARKDOWN_COMPONENTS}>{section.text}</ReactMarkdown>
      </SectionLinkContext.Provider>
    </div>
    <BookImages visuals={section.bookVisuals ?? []} token={authToken} />
    {section.bookVisualNotice && <p className="section-notice" role="status">{section.bookVisualNotice}</p>}
    {includeWeb && section.kind !== "books" && <WebImages images={section.images ?? []} notice={section.imageNotice} onCitationClick={onCitationClick} />}
    {additional.length > 0 && <div className="additional-citations" aria-label="Additional sources"><span>Additional sources</span>{additional.map((source) => <Citation key={source.id} source={source} onCitationClick={onCitationClick} />)}</div>}
    {!combined && section.notice && <p className={`section-notice ${section.status === "error" ? "error" : ""}`} role="status">{section.notice}</p>}
    {section.status === "stopped" && <p className="section-notice">Response stopped. This section may be incomplete.</p>}
  </section>;
}

function citationPlugin() {
  return (tree: Root) => {
    function walk(parent: Parent) {
      for (let index = 0; index < parent.children.length; index++) {
        const node = parent.children[index];
        if (node.type === "text" && "value" in node && typeof node.value === "string") {
          const parts = node.value.split(/(\[[BW][1-9]\d*\])/g);
          if (parts.length === 1) continue;
          const replacement: UnistNode[] = parts.filter(Boolean).map((part) => {
            const match = part.match(/^\[([BW][1-9]\d*)\]$/);
            return match
              ? { type: "link", url: `#citation-${match[1]}`, children: [{ type: "text", value: part }] } as UnistNode
              : { type: "text", value: part } as UnistNode;
          });
          parent.children.splice(index, 1, ...replacement);
          index += replacement.length - 1;
        } else if (node.type !== "link" && node.type !== "linkReference" && node.type !== "code" && node.type !== "inlineCode" && "children" in node && Array.isArray(node.children)) {
          walk(node as Parent);
        }
      }
    }
    walk(tree);
  };
}

function Citation({ source, onCitationClick }: { source: Source; onCitationClick?: () => void }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 12, top: 12 });
  const cancelClose = () => { if (timer.current) clearTimeout(timer.current); };
  const closeLater = () => {
    cancelClose();
    timer.current = setTimeout(() => {
      if (!trigger.current?.contains(document.activeElement) && !popup.current?.contains(document.activeElement)) setOpen(false);
    }, 160);
  };
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = trigger.current?.getBoundingClientRect();
      const card = popup.current?.getBoundingClientRect();
      if (!rect || !card) return;
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - card.width - 12));
      const below = window.innerHeight - rect.bottom;
      const top = below >= card.height + 8 || below >= rect.top
        ? Math.min(rect.bottom + 6, window.innerHeight - card.height - 12)
        : rect.top - card.height - 6;
      setPosition({ left, top: Math.max(12, top) });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => { window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !trigger.current?.contains(event.target) && !popup.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { if (popup.current?.contains(document.activeElement)) trigger.current?.focus(); setOpen(false); }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", escape); };
  }, [open]);
  useEffect(() => () => cancelClose(), []);
  const url = source.kind === "web" ? safeUrl(source.url) : undefined;
  return <>
    <button ref={trigger} type="button" className="citation-chip" aria-label={`Reference ${source.id}: ${source.title}`} aria-expanded={open} aria-controls={open ? id : undefined}
      onMouseEnter={() => { cancelClose(); setOpen(true); }} onMouseLeave={closeLater}
      onFocus={() => { cancelClose(); setOpen(true); }} onBlur={closeLater}
      onClick={() => { cancelClose(); setOpen(true); }}>{source.id}</button>
    {open && createPortal(<div ref={popup} id={id} className="citation-popup" role="dialog" aria-label={`Reference ${source.id}`} style={{ left: position.left, top: position.top }}
      onMouseEnter={cancelClose} onMouseLeave={closeLater} onFocus={cancelClose} onBlur={closeLater}>
      <div className="citation-popup-label"><Icon name={source.kind === "web" ? "globe" : "book"} size={15}/>{source.kind === "web" ? "WEBSITE" : "BOOK"} · {source.id}</div>
      <strong>{source.title.replace(/\.pdf$/i, "")}</strong>
      {source.kind === "books" && source.physicalPage && <small>Physical PDF page {source.physicalPage}</small>}
      {source.kind === "books" && source.excerpt
        ? <><span className="citation-excerpt-label">RETRIEVED PASSAGE</span><p>{source.excerpt}</p></>
        : <p className="citation-unavailable">Source excerpt not available for this reference.</p>}
      {url && <a href={url} target="_blank" rel="noopener noreferrer" onClick={onCitationClick}>Open source <Icon name="link" size={13}/></a>}
    </div>, document.body)}
  </>;
}

function WebImages({ images, notice, onCitationClick }: { images: WebImage[]; notice?: string; onCitationClick?: () => void }) {
  const [selected, setSelected] = useState<{ image: WebImage; src: string } | null>(null);
  const safeImages = images.flatMap((image) => {
    const parsed = webImageSchema.safeParse(image);
    return parsed.success ? [parsed.data] : [];
  }).slice(0, 3);
  if (!safeImages.length) return null;
  return <div className="web-images" role="region" aria-label="Web images and flowcharts">
    <h3>Web images and flowcharts</h3>
    {safeImages.length > 0 && <p className="web-images-note">Images and published flowcharts load from external websites, not your books. Check the source, date, patient population and usage rights; these visuals are not verified medical guidance or a personal treatment plan.</p>}
    <div className="web-image-list">{safeImages.map((image, index) => <WebImageCard key={image.url} image={image} index={index} onCitationClick={onCitationClick} onOpen={(src) => setSelected({ image, src })} />)}</div>
    {notice && <p className="web-images-note" role="status">{notice}</p>}
    {selected && <ImageViewer key={selected.image.url} image={selected.image} initialSrc={selected.src} onClose={() => setSelected(null)} onCitationClick={onCitationClick} />}
  </div>;
}

function WebImageCard({ image, index, onCitationClick, onOpen }: { image: WebImage; index: number; onCitationClick?: () => void; onOpen: (src: string) => void }) {
  const [preview, setPreview] = useState<"original" | "thumbnail" | "unavailable">("original");
  const caption = image.caption ?? `Web image from ${new URL(image.sourceUrl).hostname}`;
  const src = preview === "thumbnail" ? image.thumbnailUrl : image.url;
  return <figure className="web-image-card">
    {preview === "unavailable"
      ? <div className="web-image-unavailable" role="status">This image could not be loaded. Open the source page to view it.</div>
      : <button type="button" className="web-image-preview" aria-label={`Enlarge image ${index + 1}`} aria-haspopup="dialog" onClick={() => src && onOpen(src)}>
        {/* Remote provider URLs are rendered directly; Next image optimization needs a server and would proxy untrusted URLs. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={caption} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setPreview(preview === "original" && image.thumbnailUrl && image.thumbnailUrl !== image.url ? "thumbnail" : "unavailable")} />
      </button>}
    <figcaption>
      <p title={caption}>{caption}</p>
      {preview === "thumbnail" && <p className="web-images-note">Showing a smaller preview because the original could not be loaded.</p>}
      <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" onClick={onCitationClick}>View source: {new URL(image.sourceUrl).hostname}<Icon name="link" size={13} /></a>
    </figcaption>
  </figure>;
}

function ImageViewer({ image, initialSrc, onClose, onCitationClick }: { image: WebImage; initialSrc: string; onClose: () => void; onCitationClick?: () => void }) {
  const [src, setSrc] = useState<string | undefined>(initialSrc);
  const caption = image.caption ?? `Web image from ${new URL(image.sourceUrl).hostname}`;
  return <ImageDialog caption={caption} onClose={onClose} source={<a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" onClick={onCitationClick}>View source: {new URL(image.sourceUrl).hostname}<Icon name="link" size={13} /></a>}>
    {src
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={src} alt={caption} referrerPolicy="no-referrer" onError={() => setSrc(src === image.url && image.thumbnailUrl && image.thumbnailUrl !== src ? image.thumbnailUrl : undefined)} />
      : <p className="web-image-unavailable" role="status">This image could not be loaded. Open the source page to view it.</p>}
  </ImageDialog>;
}

function ImageDialog({ caption, onClose, children, source }: { caption: string; onClose: () => void; children: ReactNode; source: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element?.showModal();
    return () => {
      if (element?.open) element.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  return <dialog ref={dialog} className="image-viewer" aria-label="Image preview" onClose={(event) => {
    if (!event.currentTarget.open) onClose();
  }} onClick={(event) => {
    if (event.target === event.currentTarget) dialog.current?.close();
  }}>
    <div className="image-viewer-content">
      <div className="image-viewer-toolbar"><span>Image preview</span><button type="button" className="icon-button" autoFocus aria-label="Close image preview" onClick={() => dialog.current?.close()}><Icon name="close" size={20} /></button></div>
      {children}
      <p className="image-viewer-caption">{caption}</p>
      {source}
    </div>
  </dialog>;
}

function useBookAsset(visual: BookVisual, variant: "thumbnail" | "display", token?: string): { url?: string; error?: string } {
  const { assetId, releaseId } = visual;
  const key = useMemo(() => ({ assetId, releaseId, variant, signedIn: !!token }), [assetId, releaseId, variant, token]);
  const [result, setResult] = useState<{ key: typeof key; url?: string; error?: string }>();
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    let url: string | undefined;
    void (async () => {
      try {
        const response = await fetch(apiUrl("book-assets", `${releaseId}/${assetId}/${variant}`), {
          headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)])
        });
        if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "image/jpeg") throw new Error("Book visual unavailable");
        const reader = response.body?.getReader();
        if (!reader) throw new Error("Empty book visual response");
        const chunks: Uint8Array<ArrayBuffer>[] = [];
        let length = 0;
        try {
          while (true) {
            const part = await reader.read();
            if (part.done) break;
            length += part.value.byteLength;
            if (length > 8388608) { await reader.cancel(); throw new Error("Oversized book visual"); }
            chunks.push(new Uint8Array(part.value));
          }
        } finally { reader.releaseLock(); }
        controller.signal.throwIfAborted();
        url = URL.createObjectURL(new Blob(chunks, { type: "image/jpeg" }));
        setResult({ key, url });
      } catch {
        if (!controller.signal.aborted) setResult({ key, error: "This book visual is unavailable or your session expired." });
      }
    })();
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [assetId, releaseId, variant, token, key]);
  return !token ? { error: "Sign in to view this book visual." } : result?.key === key ? result : {};
}

function bookAttribution(visual: BookVisual) {
  return `${visual.title}${visual.edition !== "unknown" ? ` (${visual.edition})` : ""} · Physical PDF page ${visual.physicalPage} · [${visual.sourceId}]`;
}

function BookImages({ visuals, token }: { visuals: BookVisual[]; token?: string }) {
  const [selected, setSelected] = useState<BookVisual>();
  if (!visuals.length) return null;
  return <div className="web-images" role="region" aria-label="Book figures, tables and flowcharts">
    <h3>Book figures, tables and flowcharts</h3>
    <p className="web-images-note">Reviewed source visuals from the pilot sample, not current clinical guidance. Labels and table cells are not used as answer evidence.</p>
    <div className="web-image-list">{visuals.map((visual, index) => <BookImageCard key={`${visual.releaseId}-${visual.assetId}`} visual={visual} index={index} token={token} onOpen={() => setSelected(visual)} />)}</div>
    {selected && token && <BookImageViewer key={`${selected.releaseId}-${selected.assetId}`} visual={selected} token={token} onClose={() => setSelected(undefined)} />}
  </div>;
}

function BookImageCard({ visual, index, token, onOpen }: { visual: BookVisual; index: number; token?: string; onOpen: () => void }) {
  const asset = useBookAsset(visual, "thumbnail", token);
  const [failedUrl, setFailedUrl] = useState<string>();
  return <figure className="web-image-card">
    {asset.url && failedUrl !== asset.url ? <button type="button" className="web-image-preview" aria-label={`Enlarge book visual ${index + 1}`} aria-haspopup="dialog" onClick={onOpen}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset.url} alt={visual.caption} loading="lazy" decoding="async" onError={() => setFailedUrl(asset.url)} />
    </button> : <div className="web-image-unavailable" role="status">{asset.error ?? (failedUrl ? "This book visual could not be displayed." : "Loading protected book visual...")}</div>}
    <figcaption><p title={visual.caption}>{visual.caption}</p><small>{bookAttribution(visual)}</small></figcaption>
  </figure>;
}

function BookImageViewer({ visual, token, onClose }: { visual: BookVisual; token: string; onClose: () => void }) {
  const asset = useBookAsset(visual, "display", token);
  const [failed, setFailed] = useState(false);
  return <ImageDialog caption={visual.caption} onClose={onClose} source={<p className="web-images-note">{bookAttribution(visual)}</p>}>
    {asset.url && !failed
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={asset.url} alt={visual.caption} onError={() => setFailed(true)} />
      : <p className="web-image-unavailable" role="status">{asset.error ?? (failed ? "This book visual could not be displayed." : "Loading protected book visual...")}</p>}
  </ImageDialog>;
}
