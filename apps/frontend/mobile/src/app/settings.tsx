import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import Constants from "expo-constants";
import { useRouter } from "expo-router";

import { medicalDisclaimer } from "@/legal/disclaimer";
import { editProfileParams, onboardingRoute } from "@/profile/gate-decision";
import { useSession } from "@/session/session-context";
import { spacing, useTheme } from "@/theme";
import { AppText, Button, Card, Screen } from "@/ui";

export default function SettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { user, signOut } = useSession();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const version = Constants.expoConfig?.version ?? "unknown";

  async function handleSignOut() {
    setSigningOut(true);
    setError("");
    try {
      await signOut();
    } catch {
      setError("Sign out did not finish. Try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        {user ? (
          <Card>
            <AppText variant="heading">{user.name ?? "Signed in"}</AppText>
            <AppText variant="body" tone="muted">{user.email}</AppText>
          </Card>
        ) : null}
        <Button
          variant="secondary"
          title="Edit profile"
          accessibilityLabel="Edit your profile"
          onPress={() => router.push({ pathname: onboardingRoute, params: editProfileParams })}
        />
        <Button
          variant="secondary"
          title="Sign out"
          accessibilityLabel="Sign out of Medeula"
          loading={signingOut}
          onPress={() => void handleSignOut()}
        />
        {error ? <AppText tone="danger" accessibilityRole="alert">{error}</AppText> : null}
        <Card style={{ backgroundColor: theme.colors.warningSurface }}>
          <AppText variant="label">Medical disclaimer</AppText>
          <AppText variant="body">{medicalDisclaimer}</AppText>
        </Card>
        <AppText variant="caption" tone="muted">Version {version}</AppText>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.lg, paddingBottom: spacing.xxl }
});
