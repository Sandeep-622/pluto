// Where ID tokens come from: Google in the real app, a local test token in the demo app.
export type IdentityProvider = {
  label: string;
  // Shown instead of starting sign-in when this build cannot sign in at all.
  unavailableReason: string | null;
  // Resolves to an ID token, or null when the person cancels.
  signIn: () => Promise<string | null>;
  // Silent renewal for the remembered account. Resolves to null when there is none.
  renew: () => Promise<string | null>;
  // Best effort: the local session is already cleared when this runs.
  signOut: () => Promise<void>;
};
