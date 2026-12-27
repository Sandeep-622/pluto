import { authStorageKey, isAuthSessionValid, msUntilSessionRefresh, parseGoogleCredential, restoreAuthSession, type AuthSession } from "@pluto/shared/auth";

export { authStorageKey, isAuthSessionValid, msUntilSessionRefresh, parseGoogleCredential, restoreAuthSession, type AuthSession };

export function googleClientId(): string {
  const value = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
  if (!value) throw new Error("Google sign-in is not configured. Set NEXT_PUBLIC_GOOGLE_CLIENT_ID and rebuild the website.");
  return value;
}
