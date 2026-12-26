"use client";

import { useState } from "react";
import { KIND_LABEL, SPECIALTIES, TOOLS, searchTools, sortByName } from "@/lib/calculators/registry";
import type { Specialty, ToolKind } from "@/lib/calculators/types";
import { Icon } from "../icon";

export type BrowseLevel = { step: "root" } | { step: "kind"; kind: ToolKind } | { step: "list"; kind: ToolKind; specialty: Specialty };

const kindTitle: Record<ToolKind, string> = { calculator: "Calculators", score: "Scores & criteria" };

/** Shared Tools menu flow: Calculators / Scores › department › tools, searchable at every level. */
export function ToolsBrowser({ onPick, onPickDepartment, level, setLevel }: { onPick: (id: string) => void; onPickDepartment?: (specialtyId: string, kind: ToolKind) => void; level: BrowseLevel; setLevel: (level: BrowseLevel) => void }) {
  const [query, setQuery] = useState("");
  const kind = level.step === "root" ? undefined : level.kind;
  const pool = TOOLS.filter((t) => (!kind || t.kind === kind) && (level.step !== "list" || t.specialty === level.specialty));
  const results = query.trim() ? searchTools(query, pool) : [];
  const go = (next: BrowseLevel) => { setLevel(next); setQuery(""); };
  const back = () => go(level.step === "list" ? { step: "kind", kind: level.kind } : { step: "root" });

  return <>
    {level.step !== "root" && <button type="button" className="tools-crumb" onClick={back}>
      <Icon name="chevron" size={12} style={{ transform: "rotate(180deg)" }}/>{kind && kindTitle[kind]}{level.step === "list" && ` / ${level.specialty}`}
    </button>}
    <label className="calc-search small">
      <Icon name="search" size={13}/>
      <span className="sr-only">Search tools</span>
      <input type="search" value={query} placeholder="e.g. fluids" onChange={(event) => setQuery(event.target.value)} autoFocus/>
    </label>
    <div className="tools-list">
      {query.trim() ? <>
        {results.length === 0 && <p className="sidebar-calc-empty">No tools match “{query}”.</p>}
        {results.map((t) => <button type="button" key={t.id} className="tools-item" onClick={() => onPick(t.id)}>
          <span>{t.name}</span><small>{t.specialty} · {KIND_LABEL[t.kind]}</small>
        </button>)}
      </> : level.step === "root" ? (["calculator", "score"] as ToolKind[]).map((k) => <button type="button" key={k} className="tools-item nav" onClick={() => go({ step: "kind", kind: k })}>
        <span>{kindTitle[k]}</span><small>{TOOLS.filter((t) => t.kind === k).length}</small>
      </button>) : level.step === "kind" ? SPECIALTIES.filter((s) => pool.some((t) => t.specialty === s.name)).map((s) => <button type="button" key={s.id} className="tools-item nav" onClick={() => (onPickDepartment ? onPickDepartment(s.id, level.kind) : go({ step: "list", kind: level.kind, specialty: s.name }))}>
        <span>{s.name}</span><small>{pool.filter((t) => t.specialty === s.name).length}</small>
      </button>) : sortByName(pool).map((t) => <button type="button" key={t.id} className="tools-item" onClick={() => onPick(t.id)}>
        <span>{t.name}</span><small>{t.purpose}</small>
      </button>)}
    </div>
  </>;
}
