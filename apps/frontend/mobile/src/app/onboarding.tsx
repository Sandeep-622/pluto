import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ageBandOptions, roleOptions, type AgeBand, type Role } from "@pluto/shared/contract";

import { ApiError, isUnauthorizedError } from "@/api/client";
import { saveProfile } from "@/api/profile";
import { editProfileParams } from "@/profile/gate-decision";
import { useProfileGate } from "@/profile/profile-gate";
import { parseProfileDraft } from "@/profile/profile-model";
import { OptionRow } from "@/profile/profile-options";
import { useSession } from "@/session/session-context";
import { spacing } from "@/theme";
import { AppText, Button, Card, Screen } from "@/ui";

// Wording follows the web onboarding screen.
const whyWeAsk = "This helps us understand who Medeula is helping.";
const askedOnce = "You'll only be asked once.";
const usageNote = "We record usage statistics, but never the text of your questions.";
const saveFailed = "Your profile could not be saved. Check your connection and try again.";

export default function OnboardingScreen() {
  const { token, user, expireSession } = useSession();
  const { markCompleted } = useProfileGate();
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const editing = mode === editProfileParams.mode;
  const [role, setRole] = useState<Role | null>(null);
  const [ageBand, setAgeBand] = useState<AgeBand | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const draft = parseProfileDraft({ role, ageBand });

  async function submit() {
    if (!draft || !token || saving) return;
    setSaving(true);
    setError("");
    try {
      await saveProfile(token, draft);
      markCompleted();
      router.replace("/");
    } catch (failure) {
      setSaving(false);
      setError(failure instanceof ApiError ? failure.message : saveFailed);
      if (isUnauthorizedError(failure)) await expireSession();
    }
  }

  const firstName = user?.name?.trim().split(" ")[0];
  const eyebrow = firstName ? `WELCOME, ${firstName.toUpperCase()}` : "WELCOME";
  const privacy = editing ? `${whyWeAsk} ${usageNote}` : `${whyWeAsk} ${askedOnce} ${usageNote}`;
  const submitLabel = editing ? "Save changes" : "Continue to Medeula";

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        {editing ? null : <AppText variant="caption" tone="muted">{eyebrow}</AppText>}
        <AppText variant="heading" accessibilityRole="header">{editing ? "Edit your profile" : "Tell us a little about you"}</AppText>
        <Card>
          <AppText variant="body" tone="muted">{privacy}</AppText>
        </Card>
        <View accessibilityRole="radiogroup" accessibilityLabel="I am a…" style={styles.group}>
          <AppText variant="label">I am a…</AppText>
          {roleOptions.map((option) => (
            <OptionRow
              key={option.value}
              label={option.label}
              hint={option.hint}
              selected={role === option.value}
              onPress={() => setRole(option.value)}
            />
          ))}
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel="Age range" style={styles.group}>
          <AppText variant="label">Age range</AppText>
          {ageBandOptions.map((option) => (
            <OptionRow
              key={option.value}
              label={option.label}
              selected={ageBand === option.value}
              onPress={() => setAgeBand(option.value)}
            />
          ))}
        </View>
        {error ? <AppText tone="danger" accessibilityRole="alert">{error}</AppText> : null}
        <Button
          title={submitLabel}
          accessibilityLabel={submitLabel}
          disabled={!draft}
          loading={saving}
          onPress={() => void submit()}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.lg, paddingBottom: spacing.xxl },
  group: { gap: spacing.sm }
});
