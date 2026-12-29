import { createContext, useCallback, useContext, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import { profileRequestSchema, type ProfileRequest } from "@pluto/shared/contract";
import { isUnauthorizedError } from "@/api/client";
import { getProfile, saveProfile } from "@/api/profile";
import type { ProfileStatus } from "@/session/app-stage";
import { useSession } from "@/session/session-context";
import { userStore } from "@/storage/local-store";

const cacheKey = "profile";
const checkTimeoutMs = 8_000;

type ProfileValue = { status: ProfileStatus; submit: (profile: ProfileRequest) => Promise<void> };

const ProfileContext = createContext<ProfileValue | null>(null);

export function useProfile(): ProfileValue {
  const value = useContext(ProfileContext);
  if (!value) throw new Error("useProfile must be used inside ProfileProvider.");
  return value;
}

function hasCachedProfile(): boolean {
  try {
    return profileRequestSchema.safeParse(JSON.parse(userStore.get(cacheKey) ?? "null")).success;
  } catch {
    return false;
  }
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  // Keyed by person, so each sign-in starts one fresh check and token renewals do not.
  return <ProfileCheck key={user?.email ?? ""} signedIn={user !== null}>{children}</ProfileCheck>;
}

function ProfileCheck({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const { token, expireSession } = useSession();
  const [status, setStatus] = useState<ProfileStatus>(() => (signedIn && hasCachedProfile() ? "done" : "checking"));

  const requestProfile = useEffectEvent((signal: AbortSignal) =>
    token ? getProfile(token, signal) : Promise.reject(new Error("The session has no token."))
  );
  const endSession = useEffectEvent(() => expireSession());

  const pending = signedIn && status === "checking";
  useEffect(() => {
    if (!pending) return;
    let current = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), checkTimeoutMs);
    requestProfile(controller.signal)
      .then(({ completed, role, ageBand }) => {
        if (!current) return;
        if (completed) userStore.set(cacheKey, JSON.stringify({ role, ageBand }));
        setStatus(completed ? "done" : "needed");
      })
      .catch((error: unknown) => {
        if (!current) return;
        if (isUnauthorizedError(error)) return void endSession();
        // Like the web, a profile that cannot be checked never blocks the app. It is checked again on the next start.
        setStatus("done");
      })
      .finally(() => clearTimeout(timer));
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [pending]);

  const submit = useCallback(
    async (profile: ProfileRequest) => {
      if (!token) return;
      await saveProfile(token, profile);
      userStore.set(cacheKey, JSON.stringify(profile));
      setStatus("done");
    },
    [token]
  );

  const value = useMemo(() => ({ status, submit }), [status, submit]);
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
