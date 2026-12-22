"use client";

import { useEffect, useRef } from "react";
import type { CalcItem } from "@/lib/calculators/history";
import { findTool } from "@/lib/calculators/registry";

/** Top-bar button listing this conversation's finished calculations; shown only once one has a result. */
export function CalcHistoryMenu({ items, onOpen, open, setOpen }: { items: CalcItem[]; onOpen: (item: CalcItem) => void; open: boolean; setOpen: (open: boolean) => void }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (root.current && !root.current.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open, setOpen]);
  const done = items.filter((i) => i.result && findTool(i.toolId));
  if (!done.length) return null;

  return <div className="calc-history" ref={root}>
    <button type="button" className="room-action-btn calc-history-btn" aria-label={`Tools used (${done.length})`} title={`Tools used (${done.length})`} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
      Tools used
    </button>
    {open && <div className="calc-history-panel" role="dialog" aria-label="Tools used in this conversation">
      <div className="calc-history-head">Tools used in this chat</div>
      <ul>{done.map((item) => {
        const tool = findTool(item.toolId)!;
        return <li key={item.id}><button type="button" onClick={() => { setOpen(false); onOpen(item); }}>
          <span className="calc-history-row"><strong>{tool.name}</strong></span>
          <span className="calc-history-result">{item.result!.replace(`${tool.name}: `, "")}</span>
        </button></li>;
      })}</ul>
    </div>}
  </div>;
}
