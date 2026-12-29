import { calcHistoryKey, parseCalcHistory, type CalcHistory } from "@pluto/shared/calculators/history";

export * from "@pluto/shared/calculators/history";

export function loadCalcHistory(): CalcHistory {
  try { return parseCalcHistory(localStorage.getItem(calcHistoryKey)); } catch { return {}; }
}

export function saveCalcHistory(history: CalcHistory) {
  try { localStorage.setItem(calcHistoryKey, JSON.stringify(history)); } catch { /* storage full or blocked: keep it in memory only */ }
}
