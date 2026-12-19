"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ToolKind } from "@/lib/calculators/types";
import { Icon } from "../icon";
import { ToolsBrowser, type BrowseLevel } from "./tools-browser";

/** Sidebar "Tools" row: flyout to its right with Calculators / Scores › department; the department's tools open on the page. */
export function SidebarCalculate({ active, onOpenTool, onOpenSpecialty }: { active: boolean; onOpenTool: (id: string) => void; onOpenSpecialty: (id: string, kind: ToolKind) => void }) {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<BrowseLevel>({ step: "root" });
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const place = () => { const r = trigger.current!.getBoundingClientRect(); setPos({ top: r.top, left: r.right + 10 }); };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const onDown = (event: MouseEvent) => { if (root.current && !root.current.contains(event.target as Node)) setOpen(false); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [open]);

  return <div className="sidebar-calc" ref={root}>
    <button ref={trigger} type="button" className={`sidebar-calc-trigger ${active ? "active" : ""}`} aria-expanded={open} aria-haspopup="dialog" onClick={() => { setOpen((v) => !v); setLevel({ step: "root" }); }}>
      <Icon name="calculator" size={17}/>
      <span>Tools</span>
    </button>
    {open && <div className="tools-panel sidebar-flyout" role="dialog" aria-label="Tools" style={pos ? { top: pos.top, left: pos.left } : undefined}>
      <ToolsBrowser level={level} setLevel={setLevel} onPick={(id) => { setOpen(false); onOpenTool(id); }} onPickDepartment={(id, kind) => { setOpen(false); onOpenSpecialty(id, kind); }}/>
    </div>}
  </div>;
}
