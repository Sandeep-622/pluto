// Where ID tokens come from: Google in the real app, a local test token in the demo app.
export type IdentityProvider = {
  label: string;
  // Shown instead of starting sign-in when this build cannot sign in at all.
  unavailableReason: string | null;
  // Resolves to an ID token, or null when the person cancels.
  signIn: () => Promise<string | null>;
  // Renewal of this account without showing anything. Resolves to null when that is not possible.
  renew: (email: string) => Promise<string | null>;
  // Second chance for an ended session. It may show Google's sheet, so it only runs when the person opens the app.
  resume: () => Promise<string | null>;
  // Best effort: the local session is already cleared when this runs.
  signOut: () => Promise<void>;
  // Demo app only: a second way in, for a person without a profile.
  newUser?: { label: string; signIn: () => Promise<string | null> };
};
