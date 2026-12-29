import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { roleOptions, type AgeBand, type Role } from "@pluto/shared/contract";
import { ApiError, isUnauthorizedError } from "@/api/client";
import { AgeField } from "@/profile/age-field";
import { useProfile } from "@/profile/profile-context";
import { parseProfileDraft } from "@/profile/profile-model";
import { RoleCard } from "@/profile/role-card";
import { useSession } from "@/session/session-context";
import { textStyle } from "@/theme";
import { AppText, Brand, Button, Card, Notice, Screen, ThemeToggle } from "@/ui";

const saveFailed = "Your profile could not be saved. Check your connection and try again.";

export default function OnboardingScreen() {
  const { user, expireSession } = useSession();
  const { submit } = useProfile();
  const [role, setRole] = useState<Role | null>(null);
  const [ageBand, setAgeBand] = useState<AgeBand | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const draft = parseProfileDraft({ role, ageBand });
  const firstName = user?.name?.trim().split(" ")[0];

  async function handleSubmit() {
    if (!draft || saving) return;
    setSaving(true);
    setError("");
    try {
      await submit(draft);
    } catch (failure) {
      if (isUnauthorizedError(failure)) return void (await expireSession());
      setError(failure instanceof ApiError ? failure.message : saveFailed);
      setSaving(false);
    }
  }

  return (
    <Screen dotted>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Brand />
          <ThemeToggle outlined />
        </View>
        <View style={styles.main}>
          <Card style={styles.card}>
            <AppText variant="eyebrow" tone="accent">{firstName ? `WELCOME, ${firstName.toUpperCase()}` : "WELCOME"}</AppText>
            <AppText variant="title" accessibilityRole="header" style={styles.title}>Tell us a little about you</AppText>
            <AppText variant="copy" tone="copy" style={styles.copy}>
              This helps us understand who Medeula is helping. You’ll only be asked once. We record usage statistics, but never the text of your questions.
            </AppText>
            <View accessibilityRole="radiogroup" accessibilityLabel="I am a…" style={styles.roles}>
              <AppText style={styles.legend}>I am a…</AppText>
              {roleOptions.map((option) => (
                <RoleCard
                  key={option.value}
                  label={option.label}
                  hint={option.hint}
                  selected={role === option.value}
                  onPress={() => setRole(option.value)}
                />
              ))}
            </View>
            <AgeField value={ageBand} onChange={setAgeBand} />
            {error ? <View style={styles.error}><Notice message={error} /></View> : null}
            <Button
              title={saving ? "Saving…" : "Continue to Medeula"}
              trailingIcon="chevron"
              disabled={!draft}
              loading={saving}
              onPress={() => void handleSubmit()}
            />
          </Card>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingTop: 20, paddingHorizontal: 18, paddingBottom: 18 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  main: { flexGrow: 1, justifyContent: "center", paddingVertical: 28 },
  card: { paddingHorizontal: 18 },
  title: { marginTop: 12, marginBottom: 10 },
  copy: { marginBottom: 18 },
  roles: { gap: 10, marginBottom: 18 },
  legend: textStyle("semibold", 11),
  error: { marginBottom: 16 }
});
