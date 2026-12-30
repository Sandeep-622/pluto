import { requireOptionalNativeModule } from "expo";
import { Platform, TurboModuleRegistry } from "react-native";
import { resumeWithCredentials, signInWithCredentials, type GoogleCredentials } from "@/auth/google-credentials";
import type { IdentityProvider } from "@/auth/identity-provider";
import { SignInError } from "@/auth/sign-in-rules";
import { config } from "@/config";

type GoogleSignInLibrary = typeof import("@react-native-google-signin/google-signin");

const renewTimeoutMs = 15_000;

// Android signs in with Credential Manager, which has Google's bottom sheet. The library stays for the iPhone, and for
// renewal on both: it is the only one of the two that renews without showing anything.
const credentials = Platform.OS === "android" ? requireOptionalNativeModule<GoogleCredentials>("GoogleCredentials") : null;

function unavailableReason(): string | null {
  // The library throws when it is imported without its native module (for example in Expo Go).
  const missing = TurboModuleRegistry.get("RNGoogleSignin") === null || (Platform.OS === "android" && credentials === null);
  if (missing) return "Google sign-in needs the installed Medeula app.";
  // Calling the iOS library without a client ID crashes the app, so it is never loaded in that case.
  if (Platform.OS === "ios" && !config.googleIosClientId) return "Google sign-in is not set up for iPhone yet. Please use Medeula on the web or on Android for now.";
  return null;
}

// `accountName` makes Android renew this account and no other. The iPhone library ignores it.
async function loadLibrary(accountName?: string): Promise<GoogleSignInLibrary> {
  const library = await import("@react-native-google-signin/google-signin");
  library.GoogleSignin.configure({
    webClientId: config.googleWebClientId,
    iosClientId: config.googleIosClientId,
    scopes: ["openid", "email", "profile"],
    offlineAccess: false,
    accountName
  });
  return library;
}

async function signInWithLibrary(): Promise<string | null> {
  const { GoogleSignin, isErrorWithCode, statusCodes } = await loadLibrary();
  try {
    const response = await GoogleSignin.signIn();
    if (response.type === "cancelled") return null;
    if (!response.data.idToken) throw new Error("Google sign-in returned no ID token.");
    return response.data.idToken;
  } catch (error) {
    if (isErrorWithCode(error) && error.code === statusCodes.IN_PROGRESS) return null;
    throw error;
  }
}

// Google's own dialog can install or update Play services. The message on the sign-in screen stays behind it.
async function offerPlayServicesUpdate(): Promise<void> {
  const { GoogleSignin } = await loadLibrary();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true }).catch(() => undefined);
}

async function signIn(): Promise<string | null> {
  if (!credentials) return signInWithLibrary();
  try {
    return await signInWithCredentials(credentials, config.googleWebClientId);
  } catch (error) {
    if (error instanceof SignInError && error.problem === "playServices") await offerPlayServicesUpdate();
    throw error;
  }
}

async function renew(email: string): Promise<string | null> {
  const { GoogleSignin } = await loadLibrary(email);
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

async function resume(): Promise<string | null> {
  return credentials ? resumeWithCredentials(credentials, config.googleWebClientId) : null;
}

// Both are cleared so that neither renews or picks the account again on its own. A failure only means that Google may
// offer the same account first next time.
async function signOut(): Promise<void> {
  const library = loadLibrary().then(({ GoogleSignin }) => GoogleSignin.signOut());
  await Promise.allSettled([library, credentials?.clear()]);
}

const reason = unavailableReason();

export const googleIdentity: IdentityProvider = {
  label: "Sign in with Google",
  unavailableReason: reason,
  signIn,
  renew: reason === null ? renew : async () => null,
  resume: reason === null ? resume : async () => null,
  signOut: reason === null ? signOut : async () => undefined
};
