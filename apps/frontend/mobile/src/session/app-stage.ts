import type { SessionStatus } from "@/auth/session-state";

export type ProfileStatus = "checking" | "needed" | "done";

// The one screen group a person can be in. Mirrors the order of checks in the web's chat-app.tsx.
export type AppStage = "loading" | "signIn" | "onboarding" | "chat";

export function appStage(session: SessionStatus, profile: ProfileStatus): AppStage {
  if (session === "loading") return "loading";
  if (session === "signedOut") return "signIn";
  if (profile === "checking") return "loading";
  return profile === "needed" ? "onboarding" : "chat";
}
