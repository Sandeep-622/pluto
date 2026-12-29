import { useState } from "react";
import { StyleSheet } from "react-native";
import { isGoogleSignInAvailable } from "@/auth/google-sign-in";
import { signInFailureMessage } from "@/auth/sign-in-rules";
import { medicalDisclaimer } from "@/legal/disclaimer";
import { useSession, useSessionNotice } from "@/session/session-context";
import { spacing } from "@/theme";
import { AppText, Button, Screen } from "@/ui";

// Checked once. Without the native module (Expo Go) the sign-in library cannot be used at all.
const googleSignInAvailable = isGoogleSignInAvailable();

export default function SignInScreen() {
  const { signIn } = useSession();
  const notice = useSessionNotice();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const continueWithGoogle = async () => {
    setPending(true);
    setError(null);
    try {
      await signIn();
    } catch (caught) {
      setError(signInFailureMessage(caught));
    } finally {
      setPending(false);
    }
  };

  return (
    <Screen style={styles.screen}>
      <AppText variant="title">Medeula</AppText>
      <AppText tone="muted">Sign in with your Google account to continue.</AppText>
      {notice ? <AppText>{notice}</AppText> : null}
      {googleSignInAvailable ? (
        <Button title="Continue with Google" loading={pending} onPress={() => void continueWithGoogle()} />
      ) : (
        <AppText tone="muted">Google sign-in needs the Medeula Android app build</AppText>
      )}
      {error ? <AppText tone="danger">{error}</AppText> : null}
      <AppText variant="caption" tone="muted">
        {medicalDisclaimer}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { justifyContent: "center", gap: spacing.md }
});
