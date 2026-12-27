type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
};

let socialLoginInit: Promise<typeof import("@capgo/capacitor-social-login").SocialLogin> | undefined;
let initializedWebClientId: string | undefined;
let inFlightSilentRefresh: Promise<string | null> | undefined;

export function isNativeCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  try {
    return cap?.isNativePlatform?.() === true;
  } catch {
    return false;
  }
}

async function getSocialLogin(webClientId: string) {
  if (socialLoginInit && initializedWebClientId === webClientId) return socialLoginInit;
  initializedWebClientId = webClientId;
  socialLoginInit = import("@capgo/capacitor-social-login")
    .then(async ({ SocialLogin }) => {
      await SocialLogin.initialize({
        google: {
          webClientId,
          mode: "online",
          // We only need the OIDC idToken; skipping AuthorizationClient avoids a hang on stock BridgeActivity.
          skipAuthOnlyAuthorizationAfterSignIn: true
        }
      });
      return SocialLogin;
    })
    .catch((error) => {
      socialLoginInit = undefined;
      initializedWebClientId = undefined;
      throw error;
    });
  return socialLoginInit;
}

const nativeSignInTimeoutMs = 60_000;
const silentRefreshTimeoutMs = 15_000;

function extractIdToken(result: unknown): string | undefined {
  if (result && typeof result === "object" && "idToken" in result && typeof result.idToken === "string" && result.idToken) {
    return result.idToken;
  }
  return undefined;
}

export async function signInWithNativeGoogle(webClientId: string): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Google sign-in timed out. Please try again.")), nativeSignInTimeoutMs);
  });
  try {
    const loginPromise = getSocialLogin(webClientId).then(async (SocialLogin) => {
      try {
        // Use Android's modern One Tap bottom sheet (GetGoogleIdOption) first; it avoids Play Services
        // firing per-account permission notifications on multi-account devices.
        return await SocialLogin.login({
          provider: "google",
          options: { style: "bottom", filterByAuthorizedAccounts: false, autoSelectEnabled: false }
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const code = typeof error === "object" && error && "code" in error ? String((error as { code?: unknown }).code) : "";
        if (code === "USER_CANCELLED" || /cancel/i.test(message)) throw error;
        // Fall back to standard Sign-In with Google dialog if One Tap reports no available credentials.
        if (/no credential|NoCredential/i.test(message)) {
          return await SocialLogin.login({
            provider: "google",
            options: { style: "standard", filterByAuthorizedAccounts: false }
          });
        }
        throw error;
      }
    });
    const { result } = await Promise.race([loginPromise, timeout]);
    const idToken = extractIdToken(result);
    if (!idToken) {
      throw new Error("Google sign-in did not return a credential. Please try again.");
    }
    return idToken;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Attempts a silent Google ID token refresh via Android Credential Manager for an already-authorized account.
 * Returns a fresh ID token on success, or null if silent refresh is unavailable (never throws).
 */
export function refreshNativeGoogleSilently(webClientId: string): Promise<string | null> {
  if (!isNativeCapacitor()) return Promise.resolve(null);
  if (inFlightSilentRefresh) return inFlightSilentRefresh;

  inFlightSilentRefresh = (async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), silentRefreshTimeoutMs);
    });
    try {
      const loginPromise = getSocialLogin(webClientId)
        .then((SocialLogin) =>
          SocialLogin.login({
            provider: "google",
            options: { style: "bottom", filterByAuthorizedAccounts: true, autoSelectEnabled: true }
          })
        )
        .then(({ result }) => extractIdToken(result) ?? null)
        .catch(() => null);
      return await Promise.race([loginPromise, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
      inFlightSilentRefresh = undefined;
    }
  })();

  return inFlightSilentRefresh;
}

export function signOutNativeGoogle(webClientId?: string): void {
  if (!isNativeCapacitor()) return;
  const clientId = webClientId ?? initializedWebClientId;
  const ready = clientId
    ? getSocialLogin(clientId)
    : import("@capgo/capacitor-social-login").then(({ SocialLogin }) => SocialLogin);
  void ready
    .then((SocialLogin) => SocialLogin.logout({ provider: "google" }))
    .catch((error) => {
      console.warn("Native Google sign-out failed:", error);
    });
}

export function registerNativeBackButton(): () => void {
  if (!isNativeCapacitor()) return () => {};
  let removed = false;
  let handle: { remove: () => Promise<void> } | undefined;

  void import("@capacitor/app")
    .then(({ App }) =>
      App.addListener("backButton", ({ canGoBack }) => {
        if (document.querySelector(".sidebar.open")) {
          const overlay = document.querySelector<HTMLElement>(".sidebar-overlay");
          if (overlay) {
            overlay.click();
            return;
          }
        }
        const openDialog = document.querySelector('[role="dialog"]');
        if (openDialog) {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          const closeButton = openDialog.querySelector<HTMLButtonElement>('button[aria-label="Close"]');
          if (closeButton && document.body.contains(openDialog)) closeButton.click();
          return;
        }
        if (canGoBack) {
          window.history.back();
          return;
        }
        void App.minimizeApp();
      })
    )
    .then((listener) => {
      if (removed) void listener.remove();
      else handle = listener;
    })
    .catch(() => { /* ignore */ });

  return () => {
    removed = true;
    void handle?.remove();
  };
}
