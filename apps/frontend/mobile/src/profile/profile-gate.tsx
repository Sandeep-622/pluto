import { createContext, useContext, useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";

import { isUnauthorizedError } from "@/api/client";
import { getProfile } from "@/api/profile";
import { decideGate, editProfileParams, gateRedirect, type ProfileLoad } from "@/profile/gate-decision";
import { subjectFromToken } from "@/profile/token-subject";
import { useSession } from "@/session/session-context";
import { spacing, useTheme } from "@/theme";
import { AppText, Button, Screen } from "@/ui";

type ProfileGateValue = { markCompleted: () => void };

const ProfileGateContext = createContext<ProfileGateValue | null>(null);

// Lets onboarding record a saved profile so the gate stops asking for it.
export function useProfileGate(): ProfileGateValue {
  const value = useContext(ProfileGateContext);
  if (!value) throw new Error("useProfileGate must be used inside ProfileGate.");
  return value;
}

// Signed-in users with an incomplete profile are sent to /onboarding. Completed users are kept off it unless editing.
export function ProfileGate({ children }: { children: ReactNode }) {
  const { status, token } = useSession();
  const subject = status === "signedIn" && token ? subjectFromToken(token) : null;
  // Keyed by session: sign-in, sign-out and a different account each start one fresh check. Token refreshes do not.
  return <ProfileCheck key={`${status}:${subject ?? ""}`} subject={subject}>{children}</ProfileCheck>;
}

// Children stay mounted at all times so the navigator is never torn down while a redirect is pending.
// Loading and error states are drawn as overlays on top of them.
function ProfileCheck({ subject, children }: { subject: string | null; children: ReactNode }) {
  const { status, token, expireSession } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const { mode } = useGlobalSearchParams<{ mode?: string }>();
  const [settled, setSettled] = useState<ProfileLoad | null>(null);
  const [attempt, setAttempt] = useState(0);
  const signedIn = status === "signedIn";

  // Effect events read the latest token and session action, so token refreshes never re-run the check.
  const requestProfile = useEffectEvent((signal: AbortSignal) =>
    token ? getProfile(token, signal) : Promise.reject(new Error("The session has no token."))
  );
  const endSession = useEffectEvent(() => expireSession());

  useEffect(() => {
    if (!signedIn || subject === null) return;
    const controller = new AbortController();
    requestProfile(controller.signal)
      .then((profile) => {
        if (!controller.signal.aborted) setSettled({ state: "loaded", completed: profile.completed });
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setSettled({ state: "error" });
        if (isUnauthorizedError(failure)) void endSession();
      });
    return () => controller.abort();
  }, [signedIn, subject, attempt]);

  function retry() {
    setSettled(null);
    setAttempt((count) => count + 1);
  }

  const load: ProfileLoad = signedIn && subject === null ? { state: "error" } : (settled ?? { state: "loading" });
  const decision = decideGate({ session: status, profile: load });
  const redirect = gateRedirect({ session: status, decision, pathname, editing: mode === editProfileParams.mode });

  // Re-runs on pathname too, so a redirect that is still needed after another navigation is not dropped.
  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, pathname, router]);

  const showError = signedIn && load.state === "error";
  const showLoading = !showError && (decision === "wait" || redirect !== null);

  return (
    <ProfileGateContext.Provider value={{ markCompleted: () => setSettled({ state: "loaded", completed: true }) }}>
      {children}
      {showError ? <ProfileError onRetry={retry} /> : null}
      {showLoading ? <ProfileLoading /> : null}
    </ProfileGateContext.Provider>
  );
}

function ProfileLoading() {
  const theme = useTheme();
  return (
    <Screen style={styles.overlay} accessibilityViewIsModal>
      <ActivityIndicator accessibilityRole="progressbar" accessibilityLabel="Checking your profile" color={theme.colors.primary} />
    </Screen>
  );
}

function ProfileError({ onRetry }: { onRetry: () => void }) {
  return (
    <Screen style={styles.overlay} accessibilityViewIsModal>
      <AppText variant="heading" accessibilityRole="header" style={styles.center}>We could not check your profile</AppText>
      <AppText variant="body" tone="muted" accessibilityRole="alert" style={styles.center}>Check your connection, then try again.</AppText>
      <Button title="Retry" accessibilityLabel="Retry checking your profile" onPress={onRetry} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.lg
  },
  center: { textAlign: "center" }
});
