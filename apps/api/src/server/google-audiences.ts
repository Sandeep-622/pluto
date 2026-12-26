// Web, Android, and iOS each have their own Google OAuth client ID, and a Google ID token is valid for any of them.
// GOOGLE_CLIENT_IDS (comma-separated) takes precedence; GOOGLE_CLIENT_ID remains the single-client fallback.
export function googleAudiences(env: { GOOGLE_CLIENT_IDS?: string; GOOGLE_CLIENT_ID?: string }): string[] {
  return parseGoogleAudiences(env.GOOGLE_CLIENT_IDS?.trim() || env.GOOGLE_CLIENT_ID || "");
}

// Splits a comma-separated list of client IDs, trimming blanks and dropping duplicates. Empty input yields an empty list.
export function parseGoogleAudiences(raw: string): string[] {
  return [...new Set(raw.split(",").map((id) => id.trim()).filter(Boolean))];
}
