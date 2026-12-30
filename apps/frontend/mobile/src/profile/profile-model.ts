import { profileRequestSchema, type ProfileRequest } from "@pluto/shared/contract";

// Returns the request body only when both choices are valid, so the submit button stays disabled until then.
export function parseProfileDraft(input: { role: string | null; ageBand: string | null }): ProfileRequest | null {
  const parsed = profileRequestSchema.safeParse(input);
  return parsed.success ? parsed.data : null;
}
