"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { KIND_LABEL } from "@/lib/calculators/registry";
import type { Field, Tool, ToolResult, Values } from "@/lib/calculators/types";
import { TOOL_INFO } from "@/lib/calculators/info";
import { Icon } from "../icon";
import { splitRange } from "./highlight";

type State = Record<string, string>;

export function makeValues(fields: Field[], state: State): Values {
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const selectValue = (key: string) => {
    const field = byKey.get(key);
    const raw = state[key];
    if (!field || field.type !== "select" || raw === undefined || raw === "") return NaN;
    return field.options[Number(raw)]?.value ?? NaN;
  };
  return {
    n: (key) => (state[key] === undefined || state[key].trim() === "" ? NaN : Number(state[key])),
    s: selectValue,
    c: (key) => state[key] === "1",
    d: (key) => (state[key] ? new Date(`${state[key]}T00:00:00`).getTime() : NaN),
    raw: (key) => state[key] ?? "",
    total: () => fields.reduce((sum, field) => sum + (field.type === "select" ? (Number.isNaN(selectValue(field.key)) ? 0 : selectValue(field.key)) : field.type === "check" && state[field.key] === "1" ? field.points ?? 1 : 0), 0),
    allSelected: () => fields.every((field) => field.type !== "select" || !Number.isNaN(selectValue(field.key)))
  };
}

/** First sentence of the detail: the interpretation / probable diagnosis. */
export function shortDetail(detail?: string) {
  if (!detail) return "";
  return detail.split(/(?<=[.!?])\s+(?=[A-Z(<>≥≤≈])/)[0];
}

export function resultText(tool: Tool, result: ToolResult) {
  return `${tool.name}: ${result.value}${result.detail ? ` — ${shortDetail(result.detail)}` : ""}`;
}

export function CalculatorView({ tool, onBack, backLabel, onInsert, onClose, initialState, onStateChange, compact = false, inChat = false }: { onStateChange?: (state: State, result: string | null) => void; tool: Tool; onBack?: () => void; backLabel?: string; onInsert?: (text: string, state: State) => void; onClose?: (state: State, text: string | null) => void; initialState?: State; compact?: boolean; inChat?: boolean }) {
  const [state, setState] = useState<State>(initialState ?? {});
  const fields = useMemo(() => tool.fields ?? [], [tool]);
  const result = useMemo(() => {
    if (!tool.compute) return null;
    try { return tool.compute(makeValues(fields, state)); } catch { return null; }
  }, [tool, fields, state]);
  const info = TOOL_INFO[tool.id];
  // Lets the chat keep this calculator's inputs and know when it has produced a result.
  const report = useRef(onStateChange);
  useEffect(() => { report.current = onStateChange; });
  const resultLine = result ? resultText(tool, result) : null;
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } report.current?.(state, resultLine); }, [state, resultLine]);
  const set = (key: string, value: string) => setState((prev) => ({ ...prev, [key]: value }));

  return <article className={`calc-view${compact ? " compact" : ""}${inChat ? " in-chat" : ""}`} aria-label={tool.name}>
    {(onBack || onClose) && <div className="calc-topbar">
      {onBack && <button type="button" className="calc-back" onClick={onBack}><Icon name="chevron" size={13} style={{ transform: "rotate(180deg)" }}/>{backLabel ?? tool.specialty}</button>}
      {onClose && <button type="button" className="calc-close" aria-label="Close calculator" onClick={() => onClose(state, result ? resultText(tool, result) : null)}><Icon name="close" size={14}/></button>}
    </div>}
    <div className="calc-body">
    <div className="calc-main">
    <header className="calc-view-head">
      {(!compact || inChat) && <div className="calc-dept">{tool.specialty}</div>}
      <div className="calc-view-title">
        <h2>{tool.name}</h2>
        <span className={`calc-kind ${tool.kind}`}>{KIND_LABEL[tool.kind]}</span>
      </div>
      <p className="calc-purpose">{tool.purpose}</p>
    </header>
    {fields.length > 0 && <div className="calc-fields">
      {fields.map((field) => {
        const id = `${tool.id}-${field.key}`;
        if (field.type === "check") {
          const on = state[field.key] === "1";
          return <div key={field.key} className={`calc-check ${on ? "on" : ""}`}>
            <span className="calc-check-label" id={`${id}-label`}>{field.label}</span>
            {(field.points ?? 1) > 1 && <small>+{field.points}</small>}
            <div className={`calc-toggle ${on ? "is-pos" : "is-neg"}`} role="radiogroup" aria-labelledby={`${id}-label`}>
              <span className="calc-toggle-thumb" aria-hidden="true"/>
              <button type="button" role="radio" aria-checked={!on} aria-label="Negative" className={!on ? "selected" : ""} onClick={() => set(field.key, "")}>−ve</button>
              <button type="button" role="radio" aria-checked={on} aria-label="Positive" className={on ? "selected" : ""} onClick={() => set(field.key, "1")}>+ve</button>
            </div>
          </div>;
        }
        if (field.type === "select") return <div key={field.key} className="calc-field">
          <span className="calc-label" id={`${id}-label`}>{field.label}</span>
          <div className="calc-options" role="radiogroup" aria-labelledby={`${id}-label`}>
            {field.options.map((option, index) => <button key={option.label} type="button" role="radio" aria-checked={state[field.key] === String(index)} className={state[field.key] === String(index) ? "selected" : ""} onClick={() => set(field.key, String(index))}>{option.label}</button>)}
          </div>
        </div>;
        return <label key={field.key} className="calc-field" htmlFor={id}>
          <span className="calc-label">{field.label}</span>
          <span className="calc-input">
            <input id={id} type={field.type === "date" ? "date" : "number"} inputMode={field.type === "number" ? "decimal" : undefined} step="any" value={state[field.key] ?? ""} onChange={(event) => set(field.key, event.target.value)}/>
            {field.type === "number" && field.unit && <span>{field.unit}</span>}
          </span>
        </label>;
      })}
    </div>}

    {tool.summary && <ul className="calc-summary">{tool.summary.map((line) => <li key={line}>{line}</li>)}</ul>}

    {tool.compute && <div className={`calc-result ${result ? `tone-${result.tone ?? "info"}` : "empty"}`} aria-live="polite">
      {result ? <>
        <strong>{result.value}</strong>
        {result.detail && <p>{shortDetail(result.detail)}</p>}
      </> : <p>Need additional information to generate a result.</p>}
    </div>}

    {(fields.length > 0 || onInsert) && <div className="calc-actions">
      {fields.length > 0 && <button type="button" className="calc-reset" onClick={() => setState({})}>Reset</button>}
      {onInsert && <button type="button" className="calc-insert" disabled={!result && !tool.summary} onClick={() => onInsert(result ? resultText(tool, result) : `Explain ${tool.name}`, state)}>{result ? "Insert result" : "Ask about this"}</button>}
    </div>}
    </div>
    {info && <aside className="calc-info" aria-label={`About ${tool.name}`}>
      <p>{info.about}</p>
      <h3>Instructions</h3>
      <p>{info.how}</p>
      <h3>Score range / output</h3>
      <ul className="calc-ranges">{info.ranges.map((line) => { const p = splitRange(line); return <li key={line}>
        {p.score && <em className="r-score">{p.score}</em>}
        <span>{p.dx && <strong className="r-dx">{p.dx}</strong>}{p.note}</span>
      </li>; })}</ul>
      <h3>When to use</h3>
      <p>{info.when}</p>
      {info.cautions && <><h3>Cautions</h3><p>{info.cautions}</p></>}
    </aside>}
    </div>

    <footer className="calc-foot">
      {tool.reference && <small>{tool.reference}</small>}
    </footer>
  </article>;
}
