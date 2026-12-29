import type { ProfileRequest } from "@pluto/shared/contract";
import { parseCachedProfile, profileKey } from "@pluto/shared/profile";

export { fetchProfile, submitProfile } from "@pluto/shared/profile";

export function readCachedProfile(email: string): ProfileRequest | null {
  try { return parseCachedProfile(localStorage.getItem(profileKey(email))); } catch { return null; }
}

export function cacheProfile(email: string, profile: ProfileRequest): void {
  try { localStorage.setItem(profileKey(email), JSON.stringify(profile)); } catch { /* The server copy is authoritative. */ }
}
