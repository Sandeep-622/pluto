import { SignInError } from "./sign-in-rules";

// "sheet" is Google's bottom sheet with every account on the phone. "returning" is the same sheet for accounts that already
// use Medeula; with exactly one, Google shows it briefly and continues without a tap. "button" is the full Google dialog,
// which can also add an account.
export type CredentialStyle = "sheet" | "returning" | "button";

export type CredentialFailure = {
  failure: "cancelled" | "noCredential" | "unavailable" | "unknown";
  // Google's own text. Used to recognise the cause, never shown.
  message: string;
  online: boolean;
};

export type CredentialResult = { idToken: string } | CredentialFailure;

// The Android module in modules/google-credentials.
export type GoogleCredentials = {
  getIdToken: (serverClientId: string, style: CredentialStyle) => Promise<CredentialResult>;
  clear: () => Promise<void>;
};

type Outcome = "cancelled" | "noAccount" | "offline" | "notConfigured" | "playServices" | "accountRejected" | "unknown";

// Google reports several problems as "cancelled", and only the message tells them apart.
export function outcomeOf({ failure, message, online }: CredentialFailure): Outcome {
  if (!online) return "offline";
  if (/developer console|\b(28404|28444)\b|\b10: /i.test(message)) return "notConfigured";
  if (/reauth failed/i.test(message)) return "accountRejected";
  // Closing the sheet several times makes Google block it for a while. The full dialog still works.
  if (/temporarily blocked|too many cancel/i.test(message)) return "unknown";
  if (failure === "noCredential") return "noAccount";
  return failure === "unavailable" ? "playServices" : failure;
}

function errorFor(outcome: Outcome): Error {
  return outcome === "cancelled" || outcome === "unknown" ? new Error("Google sign-in failed.") : new SignInError(outcome);
}

// Sign-in after a tap. Resolves to an ID token, or null when the person closed Google's sheet or dialog.
export async function signInWithCredentials(google: GoogleCredentials, serverClientId: string): Promise<string | null> {
  const sheet = await google.getIdToken(serverClientId, "sheet");
  if ("idToken" in sheet) return sheet.idToken;
  const sheetOutcome = outcomeOf(sheet);
  if (sheetOutcome === "cancelled") return null;
  if (sheetOutcome === "offline" || sheetOutcome === "notConfigured" || sheetOutcome === "playServices") throw errorFor(sheetOutcome);
  // Google can hold on to an old choice of account that no longer works. Forgetting it lets the dialog start afresh.
  if (sheetOutcome === "accountRejected") await google.clear().catch(() => undefined);

  const dialog = await google.getIdToken(serverClientId, "button");
  if ("idToken" in dialog) return dialog.idToken;
  const dialogOutcome = outcomeOf(dialog);
  if (dialogOutcome !== "cancelled") throw errorFor(dialogOutcome);
  // With no account on the phone the dialog asks to add one, so leaving it needs an explanation.
  if (sheetOutcome === "noAccount") throw errorFor("noAccount");
  return null;
}

// Signs a returning person in when they open the app. Can show Google's sheet, so it must never run from a timer.
export async function resumeWithCredentials(google: GoogleCredentials, serverClientId: string): Promise<string | null> {
  const result = await google.getIdToken(serverClientId, "returning");
  return "idToken" in result ? result.idToken : null;
}
