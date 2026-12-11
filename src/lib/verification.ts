import { apiUrl } from "./api";
import type { VerificationDetails, VerificationResponse } from "./contract";

export class VerificationAuthError extends Error {}

async function errorMessage(response: Response, fallback: string): Promise<string> {
  const data: unknown = await response.json().catch(() => null);
  return typeof data === "object" && data && "error" in data && typeof data.error === "string" ? data.error : fallback;
}

export async function fetchVerification(token: string, signal?: AbortSignal): Promise<VerificationResponse> {
  const response = await fetch(apiUrl("verification"), { headers: { Authorization: `Bearer ${token}` }, signal });
  if (response.status === 401) throw new VerificationAuthError(await errorMessage(response, "Please sign in again."));
  if (!response.ok) throw new Error(await errorMessage(response, "Your verification status could not be loaded."));
  return await response.json() as VerificationResponse;
}

export async function submitVerification(token: string, details: VerificationDetails, documents: { certificate: File; idProof: File }): Promise<VerificationResponse> {
  const form = new FormData();
  form.set("details", JSON.stringify(details));
  form.set("certificate", documents.certificate, documents.certificate.name);
  form.set("idProof", documents.idProof, documents.idProof.name);
  const response = await fetch(apiUrl("verification"), { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
  if (response.status === 401) throw new VerificationAuthError(await errorMessage(response, "Please sign in again."));
  if (!response.ok) throw new Error(await errorMessage(response, "Your verification could not be submitted. Please try again."));
  return await response.json() as VerificationResponse;
}
