import { Redirect, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, type ReactNode } from "react";
import { authGateAction } from "@/auth/auth-gate-decision";
import { useSession } from "@/session/session-context";

// Renders nothing while the stored session loads. The splash screen stays up until the status is known.
export function AuthGate({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const pathname = usePathname();

  useEffect(() => {
    if (status !== "loading") void SplashScreen.hideAsync();
  }, [status]);

  const action = authGateAction(status, pathname);
  if (action.type === "wait") return null;
  if (action.type === "redirect") return <Redirect href={action.href} />;
  return <>{children}</>;
}
