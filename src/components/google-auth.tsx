"use client";

import { useEffect, useRef } from "react";
import { googleClientId } from "@/lib/auth";
import { useTheme } from "@/lib/theme";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
          }) => void;
          renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
          prompt?: () => void;
          disableAutoSelect?: () => void;
        };
      };
    };
  }
}

const gsiScriptSrc = "https://accounts.google.com/gsi/client";
// Google's initialize() is global and keeps a single callback. It is called once per client ID, so the callback
// reads the handlers of the most recently mounted button (a remount after sign-out must not reuse stale props).
let initializedClientId: string | undefined;
let activeHandlers:
  | { onCredential: { current: (credential: string) => void }; onError: { current: (message: string) => void } }
  | undefined;

function readClientId(): { clientId?: string; configError?: string } {
  try {
    return { clientId: googleClientId() };
  } catch (error) {
    return { configError: error instanceof Error ? error.message : "Google sign-in is not configured." };
  }
}

export function GoogleSignInButton({
  disabled = false,
  onCredential,
  onError
}: {
  disabled?: boolean;
  onCredential: (credential: string) => void;
  onError: (message: string) => void;
}) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  const { resolvedTheme } = useTheme();
  const { clientId, configError } = readClientId();

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
    activeHandlers = { onCredential: onCredentialRef, onError: onErrorRef };
  }, [onCredential, onError]);

  useEffect(() => {
    if (!clientId) return;

    let cancelled = false;
    const renderGoogleButton = () => {
      if (cancelled || !buttonRef.current) return;
      const gsi = window.google?.accounts?.id;
      if (!gsi) return;
      buttonRef.current.innerHTML = "";
      if (initializedClientId !== clientId) {
        initializedClientId = clientId;
        gsi.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response.credential) activeHandlers?.onCredential.current(response.credential);
            else activeHandlers?.onError.current("Google sign-in did not return a credential. Please try again.");
          }
        });
      }
      gsi.renderButton(buttonRef.current, {
        theme: resolvedTheme === "dark" ? "filled_black" : "outline",
        size: "large",
        shape: "rectangular",
        text: "signin_with",
        width: 240
      });
    };

    if (window.google?.accounts?.id) {
      renderGoogleButton();
      return () => { cancelled = true; };
    }

    let script = document.querySelector<HTMLScriptElement>(`script[src="${gsiScriptSrc}"]`);
    const handleLoad = () => renderGoogleButton();
    const handleError = () => {
      if (!cancelled) onErrorRef.current("Could not load Google sign-in. Check your network connection or content blocker.");
    };
    if (!script) {
      script = document.createElement("script");
      script.src = gsiScriptSrc;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", handleLoad);
    script.addEventListener("error", handleError);
    return () => {
      cancelled = true;
      script?.removeEventListener("load", handleLoad);
      script?.removeEventListener("error", handleError);
    };
  }, [clientId, resolvedTheme]);

  if (configError) return <p className="auth-error-inline" role="alert">{configError}</p>;
  return <div className={`google-signin-wrap ${disabled ? "disabled" : ""}`} ref={buttonRef} />;
}
