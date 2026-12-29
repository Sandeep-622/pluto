import type { SessionStatus } from "./session-state";

type AuthGateAction = { type: "wait" } | { type: "show" } | { type: "redirect"; href: "/" | "/sign-in" };

const signInPath = "/sign-in";

// Signed-out users stay on /sign-in, and signed-in users are moved off it. Nothing is decided while the session loads.
export function authGateAction(status: SessionStatus, pathname: string): AuthGateAction {
  if (status === "loading") return { type: "wait" };
  const onSignIn = pathname === signInPath;
  if (status === "signedOut") return onSignIn ? { type: "show" } : { type: "redirect", href: signInPath };
  return onSignIn ? { type: "redirect", href: "/" } : { type: "show" };
}
