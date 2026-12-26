"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../icon";
import { ToolsBrowser, type BrowseLevel } from "./tools-browser";

/** Composer "Tools" pill: Calculators / Scores › department › tools. A picked tool opens in the chat. */
export function ToolsMenu({ disabled, onOpenTool }: { disabled?: boolean; onOpenTool: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<BrowseLevel>({ step: "root" });
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (root.current && !root.current.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  const toggle = () => { setOpen((v) => !v); setLevel({ step: "root" }); };

  return <div className="tools-menu" ref={root}>
    <button type="button" className={`tools-pill ${open ? "active" : ""}`} aria-expanded={open} aria-haspopup="dialog" disabled={disabled} onClick={toggle}>
      <Icon name="calculator" size={14}/>Tools
    </button>
    {open && <div className="tools-panel" role="dialog" aria-label="Tools">
      <ToolsBrowser level={level} setLevel={setLevel} onPick={(id) => { setOpen(false); onOpenTool(id); }}/>
    </div>}
  </div>;
}
