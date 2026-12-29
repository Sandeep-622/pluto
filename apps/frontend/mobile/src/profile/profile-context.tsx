import { createContext, useCallback, useContext, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import type { ProfileRequest } from "@pluto/shared/contract";
import { fetchProfile, parseCachedProfile, submitProfile } from "@pluto/shared/profile";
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

export function ProfileProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  // Keyed by person, so each sign-in starts one fresh check and token renewals do not.
  return <ProfileCheck key={user?.email ?? ""} signedIn={user !== null}>{children}</ProfileCheck>;
}

function ProfileCheck({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const { token } = useSession();
  const [status, setStatus] = useState<ProfileStatus>(() => (signedIn && parseCachedProfile(userStore.get(cacheKey)) ? "done" : "checking"));

  const requestProfile = useEffectEvent(() => (token ? fetchProfile(token) : Promise.resolve(null)));

  const pending = signedIn && status === "checking";
  useEffect(() => {
    if (!pending) return;
    let current = true;
    // Like the web, a profile that cannot be checked never blocks the app. It is checked again on the next start.
    const timer = setTimeout(() => finish("done"), checkTimeoutMs);
    function finish(next: ProfileStatus) {
      if (!current) return;
      current = false;
      clearTimeout(timer);
      setStatus(next);
    }
    void requestProfile().then((profile) => {
      if (!profile) return finish("done");
      if (!profile.completed || !profile.role || !profile.ageBand) return finish("needed");
      if (current) userStore.set(cacheKey, JSON.stringify({ role: profile.role, ageBand: profile.ageBand }));
      finish("done");
    });
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [pending]);

  const submit = useCallback(
    async (profile: ProfileRequest) => {
      if (!token) return;
      await submitProfile(token, profile);
      userStore.set(cacheKey, JSON.stringify(profile));
      setStatus("done");
    },
    [token]
  );

  const value = useMemo(() => ({ status, submit }), [status, submit]);
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
