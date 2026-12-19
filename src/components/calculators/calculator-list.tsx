"use client";

import { useMemo, useState } from "react";
import { KIND_LABEL, groupAlphabetically, searchTools, toolsIn } from "@/lib/calculators/registry";
import type { Specialty, ToolKind } from "@/lib/calculators/types";
import { Icon } from "../icon";
import { SpecialtyPicker } from "./specialty-picker";

const filters: { id: ToolKind | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "calculator", label: "Calculators" },
  { id: "score", label: "Scores & criteria" }
];

export function CalculatorList({ specialty, placeholder, onOpen, initialQuery = "", initialKind = "all", onSpecialtyChange }: { onSpecialtyChange?: (id: string, kind: ToolKind | "all") => void; specialty: Specialty; placeholder: string; onOpen: (id: string, from: { kind: ToolKind | "all"; query: string }) => void; initialQuery?: string; initialKind?: ToolKind | "all" }) {
  const [query, setQuery] = useState(initialQuery);
  const [kind, setKind] = useState<ToolKind | "all">(initialKind);
  const groups = useMemo(() => {
    const all = toolsIn(specialty);
    const pool = kind === "all" ? all : all.filter((t) => t.kind === kind);
    return query.trim() ? [{ letter: "", tools: searchTools(query, pool) }] : groupAlphabetically(pool);
  }, [query, kind, specialty]);
  const count = groups.reduce((n, g) => n + g.tools.length, 0);

  return <section className="calc-page" aria-label={`${specialty} calculators`}>
    <header className="calc-page-head">
      <div className="calc-crumb"><Icon name="calculator" size={15}/>Tools<span>/</span><strong>{specialty}</strong></div>
      <span className="calc-count">{count} {count === 1 ? "tool" : "tools"}</span>
    </header>
    <label className="calc-search">
      <Icon name="search" size={15}/>
      <span className="sr-only">Search {specialty} calculators</span>
      <input type="search" value={query} placeholder={placeholder} onChange={(event) => setQuery(event.target.value)} autoFocus/>
    </label>
    <div className="calc-toolbar">
      <div className="calc-filters" role="tablist" aria-label="Tool type">
        {filters.map((f) => <button key={f.id} type="button" role="tab" aria-selected={kind === f.id} className={kind === f.id ? "active" : ""} onClick={() => setKind(f.id)}>{f.label}</button>)}
      </div>
      {onSpecialtyChange && <SpecialtyPicker value={specialty} onChange={(id) => onSpecialtyChange(id, kind)}/>}
    </div>
    <div className="calc-groups">
      {count === 0 && <p className="calc-empty">No calculators match “{query}”.</p>}
      {groups.map((group) => <div className="calc-group" key={group.letter || "results"}>
        {group.letter && <div className="calc-letter">{group.letter}</div>}
        {group.tools.map((t) => <button type="button" key={t.id} className="calc-row" onClick={() => onOpen(t.id, { kind, query })}>
          <span className="calc-row-text"><strong>{t.name}</strong><small>{t.purpose}</small></span>
          <span className={`calc-kind ${t.kind}`}>{KIND_LABEL[t.kind]}</span>
          <Icon name="chevron" size={14}/>
        </button>)}
      </div>)}
    </div>
  </section>;
}
