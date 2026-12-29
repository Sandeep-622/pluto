import { z } from "zod";
import { apiFetch, apiUrl } from "./api";
import { caseSummarySchema, caseViewSchema } from "./cases-contract";

export class CaseApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
export type CaseClientScope = { groupId?: string; review?: boolean };
export function caseApiPath(id = "", action = "", scope: CaseClientScope = {}) {
  const suffix = [id, ...action.split("/")].filter(Boolean).map(encodeURIComponent).join("/");
  const params = new URLSearchParams();
  if (scope.groupId) params.set("groupId", scope.groupId);
  if (scope.review) params.set("review", "true");
  const query = params.toString();
  return `${apiUrl("cases", suffix || undefined)}${query ? `?${query}` : ""}`;
}
export async function caseFetch(token: string, url: string, init: RequestInit = {}) {
  const response = await apiFetch(url, { ...init, cache: "no-store", headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    let message = "Case request failed. Refresh to reconcile saved state before retrying.";
    const raw: unknown = await response.json().catch(() => undefined);
    if (raw && typeof raw === "object" && "error" in raw && typeof raw.error === "string") message = raw.error;
    throw new CaseApiError(message, response.status);
  }
  return response;
}
export async function caseCapabilities(token: string, signal?: AbortSignal) {
  const response = await caseFetch(token, caseApiPath("capabilities"), { signal });
  return z.object({ enabled: z.boolean(), reviewer: z.boolean(), retentionDays: z.number() }).parse(await response.json());
}
export async function listCases(token: string, scope: CaseClientScope, signal?: AbortSignal) {
  const response = await caseFetch(token, caseApiPath("", "", scope), { signal });
  return z.object({ cases: z.array(caseSummarySchema) }).parse(await response.json()).cases;
}
export async function readCase(token: string, id: string, scope: CaseClientScope, signal?: AbortSignal) {
  const response = await caseFetch(token, caseApiPath(id, "", scope), { signal });
  return z.object({ case: caseViewSchema }).parse(await response.json()).case;
}
export async function mutateCase(token: string, id: string, action: string, input: unknown, signal?: AbortSignal) {
  const response = await caseFetch(token, caseApiPath(id, action), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal
  });
  return z.object({ case: caseViewSchema }).parse(await response.json()).case;
}
