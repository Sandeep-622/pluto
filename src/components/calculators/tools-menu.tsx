"use client";

import { useEffect, useRef, useState } from "react";
import { findTool } from "@/lib/calculators/registry";
import { Icon } from "../icon";
import { CalculatorView } from "./calculator-view";
import { ToolsBrowser, type BrowseLevel } from "./tools-browser";

/** Composer "Tools" pill: Calculators / Scores › department › tools; the calculator opens in the panel. */
export function ToolsMenu({ disabled, onInsert }: { disabled?: boolean; onInsert: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<BrowseLevel>({ step: "root" });
  const [toolId, setToolId] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (root.current && !root.current.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  const toggle = () => { setOpen((v) => !v); setLevel({ step: "root" }); setToolId(null); };
  const tool = toolId ? findTool(toolId) : undefined;

  return <div className="tools-menu" ref={root}>
    <button type="button" className={`tools-pill ${open ? "active" : ""}`} aria-expanded={open} aria-haspopup="dialog" disabled={disabled} onClick={toggle}>
      <Icon name="calculator" size={14}/>Tools
    </button>
    {open && <div className={`tools-panel ${tool ? "wide" : ""}`} role="dialog" aria-label="Tools">
      {tool ? <CalculatorView key={tool.id} tool={tool} compact onBack={() => setToolId(null)} backLabel="Back" onInsert={(text) => { onInsert(text); setOpen(false); }}/>
        : <ToolsBrowser level={level} setLevel={setLevel} onPick={setToolId}/>}
    </div>}
  </div>;
}
