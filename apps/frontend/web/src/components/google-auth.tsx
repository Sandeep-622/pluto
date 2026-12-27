"use client";

import { useEffect, useRef, useState } from "react";
import { googleClientId } from "@/lib/auth";
import { isNativeCapacitor, signInWithNativeGoogle } from "@/lib/capacitor";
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
  const nativePendingRef = useRef(false);
  const [nativePending, setNativePending] = useState(false);
  const native = isNativeCapacitor();
  const { resolvedTheme } = useTheme();
  const { clientId, configError } = readClientId();

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
    activeHandlers = { onCredential: onCredentialRef, onError: onErrorRef };
  }, [onCredential, onError]);

  useEffect(() => {
    if (!clientId || native) return;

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
  }, [clientId, native, resolvedTheme]);

  if (configError) return <p className="auth-error-inline" role="alert">{configError}</p>;
  if (native && clientId) {
    const handleNativeSignIn = async () => {
      if (disabled || nativePendingRef.current) return;
      nativePendingRef.current = true;
      setNativePending(true);
      try {
        const idToken = await signInWithNativeGoogle(clientId);
        onCredentialRef.current(idToken);
      } catch (error) {
        const code = typeof error === "object" && error && "code" in error ? String((error as { code?: unknown }).code) : "";
        const message = error instanceof Error ? error.message : "Google sign-in failed. Please try again.";
        if (code !== "USER_CANCELLED" && !/cancel/i.test(message)) onErrorRef.current(message);
      } finally {
        nativePendingRef.current = false;
        setNativePending(false);
      }
    };
    return <div className={`google-signin-wrap ${disabled ? "disabled" : ""}`}>
      <button type="button" className="google-native-btn" disabled={disabled || nativePending} onClick={() => void handleNativeSignIn()}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"/>
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"/>
          <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"/>
          <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76z"/>
        </svg>
        <span>{nativePending ? "Signing in..." : "Sign in with Google"}</span>
      </button>
    </div>;
  }
  return <div className={`google-signin-wrap ${disabled ? "disabled" : ""}`} ref={buttonRef} />;
}
