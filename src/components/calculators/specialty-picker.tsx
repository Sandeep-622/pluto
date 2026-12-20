"use client";

import { useEffect, useRef, useState } from "react";
import { SPECIALTIES, searchSpecialties, toolsIn } from "@/lib/calculators/registry";
import type { Specialty } from "@/lib/calculators/types";
import { Icon } from "../icon";

/** "Speciality" dropdown on a department page: searchable list of departments with tool counts. */
export function SpecialtyPicker({ value, onChange }: { value: Specialty; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (root.current && !root.current.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  const list = query.trim() ? searchSpecialties(query) : SPECIALTIES;

  return <div className="spec-picker" ref={root}>
    <span className="spec-picker-label" id="spec-picker-label">Speciality</span>
    <button type="button" className={`spec-picker-trigger ${open ? "open" : ""}`} aria-haspopup="listbox" aria-expanded={open} aria-labelledby="spec-picker-label" onClick={() => { setOpen((v) => !v); setQuery(""); }}>
      <span>{value}</span><Icon name="chevron" size={13}/>
    </button>
    {open && <div className="spec-picker-panel">
      <label className="calc-search small">
        <Icon name="search" size={14}/>
        <span className="sr-only">Search specialities</span>
        <input type="search" value={query} placeholder="e.g. sleep" onChange={(event) => setQuery(event.target.value)} autoFocus/>
      </label>
      <ul role="listbox" aria-labelledby="spec-picker-label">
        {list.length === 0 && <li className="spec-picker-empty">No speciality matches “{query}”.</li>}
        {list.map((s) => <li key={s.id} role="option" aria-selected={s.name === value}>
          <button type="button" className={s.name === value ? "selected" : ""} onClick={() => { setOpen(false); if (s.name !== value) onChange(s.id); }}>
            <span>{s.name}</span><small>{toolsIn(s.name).length}</small>
            <i className="spec-picker-check" aria-hidden="true">{s.name === value && <Icon name="check" size={13}/>}</i>
          </button>
        </li>)}
      </ul>
    </div>}
  </div>;
}
