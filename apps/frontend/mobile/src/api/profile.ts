import type { ProfileRequest } from "@pluto/shared/contract";
import { apiRequest } from "@/api/client";
import { profileStateSchema, savedProfileSchema, type ProfileState } from "@/profile/profile-model";

export async function getProfile(token: string, signal?: AbortSignal): Promise<ProfileState> {
  const data = await apiRequest({ path: "profile", token, signal });
  return profileStateSchema.parse(data);
}

export async function saveProfile(token: string, profile: ProfileRequest): Promise<void> {
  const data = await apiRequest({
    path: "profile",
    method: "POST",
    token,
    body: { role: profile.role, ageBand: profile.ageBand }
  });
  savedProfileSchema.parse(data);
}
