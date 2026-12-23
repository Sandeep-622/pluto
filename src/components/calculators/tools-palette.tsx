"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { KIND_LABEL, SPECIALTIES, TOOLS, findTool, searchTools, sortByName } from "@/lib/calculators/registry";
import type { Specialty, Tool, ToolKind } from "@/lib/calculators/types";
import { Icon } from "../icon";
import { CalculatorView } from "./calculator-view";

type Tab = "all" | ToolKind;
type Page = { step: "home" } | { step: "dept"; specialty: Specialty } | { step: "tool"; id: string };
type Row = { key: string; label: string; meta: string; icon: "calculator" | "chevron"; run: () => void };

const TABS: [Tab, string][] = [["all", "All"], ["calculator", "Calculators"], ["score", "Scores & criteria"]];
const recentKey = "medeula.recentTools.v1";
const maxRecent = 3;

export function loadRecentTools(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(recentKey) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string" && !!findTool(id)).slice(0, maxRecent) : [];
  } catch { return []; }
}

export function pushRecentTool(list: string[], id: string): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, maxRecent);
}

/** Search pop-up for Tools, opened from the sidebar: search, kind tabs, recents and departments; tools open in the same pop-up. */
export function ToolsPalette({ onClose, onInsert }: { onClose: () => void; onInsert?: (text: string) => void }) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [page, setPage] = useState<Page>({ step: "home" });
  const [history, setHistory] = useState<Page[]>([]);
  const [recent, setRecent] = useState<string[]>(loadRecentTools);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);


  const go = (next: Page) => { setHistory((h) => [...h, page]); setPage(next); setQuery(""); setActive(0); };
  const back = () => { const prev = history.at(-1) ?? { step: "home" as const }; setHistory((h) => h.slice(0, -1)); setPage(prev); setActive(0); };
  const openTool = (id: string) => {
    const next = pushRecentTool(recent, id);
    setRecent(next);
    try { localStorage.setItem(recentKey, JSON.stringify(next)); } catch { /* storage blocked: keep in memory */ }
    go({ step: "tool", id });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (page.step === "home") onClose(); else back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => { input.current?.focus(); }, [page]);

  const pool = useMemo(() => TOOLS.filter((t) => (tab === "all" || t.kind === tab) && (page.step !== "dept" || t.specialty === page.specialty)), [tab, page]);
  const toolRow = (t: Tool, withDept = true): Row => ({ key: t.id, label: t.name, meta: withDept ? `${t.specialty} · ${KIND_LABEL[t.kind]}` : KIND_LABEL[t.kind], icon: "calculator", run: () => openTool(t.id) });

  const sections: { title: string; rows: Row[] }[] = useMemo(() => {
    if (page.step === "tool") return [];
    if (query.trim()) return [{ title: "Results", rows: searchTools(query, pool).slice(0, 60).map((t) => toolRow(t, page.step !== "dept")) }];
    if (page.step === "dept") return [{ title: page.specialty, rows: sortByName(pool).map((t) => toolRow(t, false)) }];
    const recents = recent.map(findTool).filter((t): t is Tool => !!t && (tab === "all" || t.kind === tab)).map((t) => toolRow(t));
    const depts = [...SPECIALTIES].sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ s, n: pool.filter((t) => t.specialty === s.name).length })).filter(({ n }) => n > 0)
      .map(({ s, n }): Row => ({ key: s.id, label: s.name, meta: `${n}`, icon: "chevron", run: () => go({ step: "dept", specialty: s.name }) }));
    return [...(recents.length ? [{ title: "Recents", rows: recents }] : []), { title: "Departments", rows: depts }];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, query, pool, recent, tab]);

  const rows = sections.flatMap((s) => s.rows);
  const current = Math.min(active, Math.max(rows.length - 1, 0));

  useLayoutEffect(() => { if (list.current) list.current.scrollTop = 0; }, [page, tab, query]);
  useEffect(() => { if (current === 0 && list.current) { list.current.scrollTop = 0; return; } list.current?.querySelector<HTMLElement>(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" }); }, [current]);

  const onInputKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") { event.preventDefault(); setActive((i) => Math.min(i + 1, rows.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (event.key === "Enter") { event.preventDefault(); rows[current]?.run(); }
    else if (event.key === "Backspace" && !query && page.step !== "home") back();
  };

  const tool = page.step === "tool" ? findTool(page.id) : undefined;
  let index = -1;

  const onType = (value: string) => {
    if (page.step === "tool") { setHistory((h) => [...h, page]); setPage(history.findLast((p) => p.step !== "tool") ?? { step: "home" }); }
    setQuery(value); setActive(0);
  };
  const placeholder = page.step === "dept" ? `Search in ${page.specialty}` : "Search";

  return createPortal(<div className="tools-palette-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="tools-palette" role="dialog" aria-modal="true" aria-label="Tools">
      <div className="tools-palette-head">
        <div className="tools-palette-search">
          <button type="button" className="tools-palette-back" aria-label="Back" onClick={back} disabled={page.step === "home"} style={{ visibility: page.step === "home" ? "hidden" : "visible" }}>
            <Icon name="chevron" size={13} style={{ transform: "rotate(180deg)" }}/>
          </button>
          {tool ? <span className="tools-palette-spacer"/> : <>
          <label className="sr-only" htmlFor="tools-palette-input">Search tools</label>
          <input id="tools-palette-input" ref={input} type="search" value={query} autoComplete="off" placeholder={placeholder}
            onChange={(event) => onType(event.target.value)} onKeyDown={onInputKey}/>
          </>}
          <button type="button" className="tools-palette-close" aria-label="Close" onClick={onClose}><Icon name="close" size={16}/></button>
        </div>
        {!tool && <div className="tools-palette-tabs" role="tablist">
          {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => { setTab(id); setActive(0); if (page.step === "tool") back(); input.current?.focus(); }}>{label}</button>)}
        </div>}
      </div>
      <div className={`tools-palette-list${tool ? " has-tool" : ""}`} ref={list}>
        {tool ? <CalculatorView key={tool.id} tool={tool} onInsert={onInsert ? (text) => { onInsert(text); onClose(); } : undefined}/> : <>
          {rows.length === 0 && <p className="tools-palette-empty">No tools match “{query}”.</p>}
          {sections.filter((s) => s.rows.length).map((s) => <section key={s.title}>
            <h3>{s.title}</h3>
            {s.rows.map((row) => { index += 1; const i = index; return <button key={row.key} type="button" data-index={i} className={`tools-palette-row ${i === current ? "active" : ""}`} onMouseMove={() => setActive(i)} onClick={row.run}>
              <Icon name={row.icon === "chevron" ? "tools" : "calculator"} size={15}/>
              <span className="label">{row.label}</span>
              <span className="meta">{row.meta}</span>
            </button>; })}
          </section>)}
        </>}
      </div>
    </div>
  </div>, document.body);
}
