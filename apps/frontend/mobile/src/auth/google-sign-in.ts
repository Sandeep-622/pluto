import { Platform, TurboModuleRegistry } from "react-native";
import type { IdentityProvider } from "@/auth/identity-provider";
import { PlayServicesUnavailableError } from "@/auth/sign-in-rules";
import { config } from "@/config";

type GoogleSignInLibrary = typeof import("@react-native-google-signin/google-signin");

const renewTimeoutMs = 15_000;

function unavailableReason(): string | null {
  // The library throws when it is imported without its native module (for example in Expo Go).
  if (TurboModuleRegistry.get("RNGoogleSignin") === null) return "Google sign-in needs the installed Medeula app.";
  // Calling the iOS library without a client ID crashes the app, so it is never loaded in that case.
  if (Platform.OS === "ios" && !config.googleIosClientId) return "Google sign-in is not set up for iPhone yet. Please use Medeula on the web or on Android for now.";
  return null;
}

let libraryPromise: Promise<GoogleSignInLibrary> | undefined;

function loadLibrary(): Promise<GoogleSignInLibrary> {
  libraryPromise ??= import("@react-native-google-signin/google-signin").then((library) => {
    library.GoogleSignin.configure({
      webClientId: config.googleWebClientId,
      iosClientId: config.googleIosClientId,
      scopes: ["openid", "email", "profile"],
      offlineAccess: false
    });
    return library;
  });
  return libraryPromise;
}

async function signIn(): Promise<string | null> {
  const { GoogleSignin, isErrorWithCode, statusCodes } = await loadLibrary();
  try {
    const playServices = await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    if (!playServices) throw new PlayServicesUnavailableError();
    const response = await GoogleSignin.signIn();
    if (response.type === "cancelled") return null;
    if (!response.data.idToken) throw new Error("Google sign-in returned no ID token.");
    return response.data.idToken;
  } catch (error) {
    if (!isErrorWithCode(error)) throw error;
    if (error.code === statusCodes.IN_PROGRESS) return null;
    if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new PlayServicesUnavailableError();
    throw error;
  }
}

async function renew(): Promise<string | null> {
  const { GoogleSignin } = await loadLibrary();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), renewTimeoutMs);
  });
  const silent = GoogleSignin.signInSilently().then((response) => (response.type === "success" ? response.data.idToken : null));
  try {
    return await Promise.race([silent, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// A failure only means the account picker may not show next time.
async function signOut(): Promise<void> {
  try {
    const { GoogleSignin } = await loadLibrary();
    await GoogleSignin.signOut();
  } catch {
    // Nothing to undo: the stored session was cleared before this call.
  }
}

const reason = unavailableReason();

export const googleIdentity: IdentityProvider = {
  label: "Sign in with Google",
  unavailableReason: reason,
  signIn,
  renew: reason === null ? renew : async () => null,
  signOut: reason === null ? signOut : async () => undefined
};
