// Pure profile-gate rules. No React Native or "@/" imports, so Vitest can test them directly.

// Same values as SessionStatus in session/session-context.tsx, declared here to keep this module free of "@/" imports.
type GateSession = "loading" | "signedOut" | "signedIn";

export type ProfileLoad = { state: "loading" } | { state: "error" } | { state: "loaded"; completed: boolean };

// wait: the session or profile is not known yet. onboarding: a signed-in user must complete their profile first.
// continue: the user may use the app.
type GateDecision = "wait" | "onboarding" | "continue";

export const onboardingRoute = "/onboarding";
export const homeRoute = "/";
type GateRoute = typeof onboardingRoute | typeof homeRoute;

// Settings opens onboarding with these params so a completed user can edit their profile without being sent home.
export const editProfileParams = { mode: "edit" } as const;

export function decideGate({ session, profile }: { session: GateSession; profile: ProfileLoad }): GateDecision {
  if (session === "loading") return "wait";
  if (session === "signedOut") return "continue"; // AuthGate owns signed-out users.
  if (profile.state !== "loaded") return "wait";
  return profile.completed ? "continue" : "onboarding";
}

// The route to replace the current one with, or null when the current route already fits the decision.
export function gateRedirect({ session, decision, pathname, editing }: {
  session: GateSession;
  decision: GateDecision;
  pathname: string;
  editing: boolean;
}): GateRoute | null {
  if (session !== "signedIn") return null;
  if (decision === "onboarding" && pathname !== onboardingRoute) return onboardingRoute;
  if (decision === "continue" && pathname === onboardingRoute && !editing) return homeRoute;
  return null;
}
