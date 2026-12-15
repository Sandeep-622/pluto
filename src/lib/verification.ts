import { apiUrl } from "./api";
import {
  verificationStatusSchema,
  type DoctorVerificationRequest,
  type DoctorVerificationResponse,
  type VerificationDecision,
  type VerificationReviewItem,
  type VerificationStatus
} from "./contract";

function errorFrom(data: unknown, fallback: string): string {
  return typeof data === "object" && data && "error" in data && typeof data.error === "string" ? data.error : fallback;
}

/** Resolves to null when the status cannot be checked, so a failing backend never blocks the app. */
export async function fetchVerification(token: string, signal?: AbortSignal): Promise<DoctorVerificationResponse | null> {
  try {
    const response = await fetch(apiUrl("verification"), { headers: { Authorization: `Bearer ${token}` }, signal });
    if (!response.ok) return null;
    const data = await response.json() as Partial<DoctorVerificationResponse>;
    const status = verificationStatusSchema.safeParse(data.status);
    if (!status.success) return null;
    return { ...data, status: status.data };
  } catch { return null; }
}

export async function submitVerification(token: string, request: DoctorVerificationRequest): Promise<DoctorVerificationResponse> {
  const response = await fetch(apiUrl("verification"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(request)
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorFrom(data, "Your verification request could not be sent. Please try again."));
  return data as DoctorVerificationResponse;
}

export async function fetchVerificationQueue(token: string, status: Exclude<VerificationStatus, "none">, signal?: AbortSignal): Promise<VerificationReviewItem[]> {
  const response = await fetch(`${apiUrl("verification", "review")}?status=${encodeURIComponent(status)}`, { headers: { Authorization: `Bearer ${token}` }, signal });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorFrom(data, "Verification requests could not be loaded."));
  return typeof data === "object" && data && "items" in data && Array.isArray(data.items) ? data.items as VerificationReviewItem[] : [];
}

export async function reviewVerification(token: string, decision: VerificationDecision): Promise<void> {
  const response = await fetch(apiUrl("verification", "review"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(decision)
  });
  if (!response.ok) throw new Error(errorFrom(await response.json().catch(() => null), "The decision could not be saved. Please try again."));
}
