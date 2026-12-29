import { TurboModuleRegistry } from "react-native";
import { config } from "@/config";
import { PlayServicesUnavailableError } from "@/auth/sign-in-rules";

type GoogleSignInLibrary = typeof import("@react-native-google-signin/google-signin");

// The library throws when it is imported without its native module (for example in Expo Go), so it is only loaded after this check.
export function isGoogleSignInAvailable(): boolean {
  return TurboModuleRegistry.get("RNGoogleSignin") !== null;
}

let libraryPromise: Promise<GoogleSignInLibrary> | undefined;

function loadLibrary(): Promise<GoogleSignInLibrary> {
  libraryPromise ??= import("@react-native-google-signin/google-signin").then((library) => {
    library.GoogleSignin.configure({
      webClientId: config.googleWebClientId,
      scopes: ["openid", "email", "profile"],
      offlineAccess: false
    });
    return library;
  });
  return libraryPromise;
}

// Resolves to the Google ID token, or null when the user cancels or a newer sign-in replaces this one.
export async function requestGoogleIdToken(): Promise<string | null> {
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

// Silent renewal for the account Google remembers. Resolves to null when there is none.
export async function silentGoogleIdToken(): Promise<string | null> {
  const { GoogleSignin } = await loadLibrary();
  const response = await GoogleSignin.signInSilently();
  return response.type === "success" ? response.data.idToken : null;
}

// Best effort. The local session is already cleared, so a failure only means the account picker may not show next time.
export async function signOutOfGoogle(): Promise<void> {
  try {
    const { GoogleSignin } = await loadLibrary();
    await GoogleSignin.signOut();
  } catch {
    // Nothing to undo: the stored session was cleared before this call.
  }
}
