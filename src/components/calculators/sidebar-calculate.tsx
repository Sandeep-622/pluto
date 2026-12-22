"use client";

import { useState } from "react";
import { Icon } from "../icon";
import { ToolsPalette } from "./tools-palette";

/** Sidebar "Tools" row: opens the Tools search pop-up; tools open inside it. */
export function SidebarCalculate({ active, onInsert }: { active: boolean; onInsert?: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  return <div className="sidebar-calc">
    <button type="button" className={`sidebar-calc-trigger ${active || open ? "active" : ""}`} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Icon name="calculator" size={17}/>
      <span>Tools</span>
    </button>
    {open && <ToolsPalette onClose={() => setOpen(false)} onInsert={onInsert}/>}
  </div>;
}
