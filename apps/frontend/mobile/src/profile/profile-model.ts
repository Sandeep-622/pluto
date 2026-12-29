import { z } from "zod";
import { ageBandSchema, profileRequestSchema, roleSchema, type ProfileRequest } from "@pluto/shared/contract";

// GET /api/profile. A profile only counts as completed when both role and age band are stored, as in the web app.
export const profileStateSchema = z
  .object({ completed: z.boolean(), role: roleSchema.optional(), ageBand: ageBandSchema.optional() })
  .transform((state) => ({
    completed: state.completed && state.role !== undefined && state.ageBand !== undefined,
    role: state.role,
    ageBand: state.ageBand
  }));

// POST /api/profile answers with the saved profile.
export const savedProfileSchema = z.object({ completed: z.literal(true), role: roleSchema, ageBand: ageBandSchema });

export type ProfileState = z.output<typeof profileStateSchema>;

// Returns the request body only when both choices are valid, so the submit button stays disabled until then.
export function parseProfileDraft(input: { role: string | null; ageBand: string | null }): ProfileRequest | null {
  const parsed = profileRequestSchema.safeParse(input);
  return parsed.success ? parsed.data : null;
}
