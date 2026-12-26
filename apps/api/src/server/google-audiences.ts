// Web, Android, and iOS each have their own Google OAuth client ID, and a Google ID token is valid for any of them.
// GOOGLE_CLIENT_IDS (comma-separated) takes precedence; GOOGLE_CLIENT_ID remains the single-client fallback.
export function googleAudiences(env: { GOOGLE_CLIENT_IDS?: string; GOOGLE_CLIENT_ID?: string }): string[] {
  const raw = env.GOOGLE_CLIENT_IDS?.trim() || env.GOOGLE_CLIENT_ID || "";
  return [...new Set(raw.split(",").map((id) => id.trim()).filter(Boolean))];
}
