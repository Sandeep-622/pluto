import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { identity, isDemoApp } from "@/auth/identity";
import { signInFailureMessage } from "@/auth/sign-in-rules";
import { GoogleLogo } from "@/auth/google-logo";
import { useInviteWaiting } from "@/groups";
import { useSession, useSessionNotice } from "@/session/session-context";
import { greetingStyle, radius, useTheme } from "@/theme";
import { AppText, Brand, Card, Icon, Notice, Screen, ThemeToggle } from "@/ui";

export default function SignInScreen() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { signIn } = useSession();
  const invited = useInviteWaiting();
  const sessionNotice = useSessionNotice();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const message = error ?? (noticeDismissed ? null : sessionNotice);
  const greeting = greetingStyle(width - 36);

  async function handleSignIn(getIdToken = identity.signIn) {
    setNoticeDismissed(true);
    setError(identity.unavailableReason);
    if (identity.unavailableReason) return;
    setPending(true);
    try {
      await signIn(getIdToken);
    } catch (failure) {
      setError(signInFailureMessage(failure));
    } finally {
      setPending(false);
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
          <AppText accessibilityRole="header" style={greeting}>
            {"Hey Doc, What’s on your\nclinical "}
            <AppText font="lightItalic" style={[greeting, { color: colors.accentHi }]}>radar?</AppText>
          </AppText>
          <Card>
            <AppText variant="eyebrow" tone="accent">{invited ? "STUDY GROUP INVITE" : isDemoApp ? "DEMO APP" : "GOOGLE AUTHENTICATION"}</AppText>
            <AppText variant="title" accessibilityRole="header" style={styles.title}>{invited ? "Join your study group" : "Sign in to continue"}</AppText>
            <AppText variant="copy" tone="copy" style={styles.copy}>
              {invited
                ? "Sign in to open the study group chat directly."
                : isDemoApp
                ? "Sample chats and answers from a server on this computer. No account needed."
                : "Sign in with your Google account to open the reading room and start asking questions."}
            </AppText>
            {message ? (
              <View style={styles.error}>
                <Notice message={message} onDismiss={() => { setError(null); setNoticeDismissed(true); }} />
              </View>
            ) : null}
            <View style={[styles.slot, { borderColor: colors.line }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: pending, busy: pending }}
                disabled={pending}
                onPress={() => void handleSignIn()}
                style={({ pressed }) => [
                  styles.google,
                  { borderColor: colors.lineStrong, backgroundColor: pressed ? colors.surfaceHover : colors.paper, opacity: pending ? 0.48 : 1 }
                ]}
              >
                {isDemoApp ? <Icon name="user" size={18} /> : <GoogleLogo />}
                <AppText font="medium">{pending ? "Signing in..." : identity.label}</AppText>
              </Pressable>
              {identity.newUser ? <NewUserLink label={identity.newUser.label} disabled={pending} onPress={() => void handleSignIn(identity.newUser?.signIn)} /> : null}
            </View>
            <View style={styles.note}>
              <Icon name="check" size={13} color={colors.muted} />
              <AppText variant="caption" tone="muted">
                {isDemoApp ? "Nothing leaves this computer." : "Any verified Google account is welcome."}
              </AppText>
            </View>
          </Card>
        </View>
      </ScrollView>
    </Screen>
  );
}

function NewUserLink({ label, disabled, onPress }: { label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} hitSlop={6} style={styles.newUser}>
      <AppText variant="caption" tone="accent">{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingTop: 20, paddingHorizontal: 18, paddingBottom: 18 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  main: { flexGrow: 1, justifyContent: "center", gap: 28, paddingVertical: 24 },
  title: { marginTop: 12, marginBottom: 10 },
  copy: { marginBottom: 22 },
  error: { marginBottom: 16 },
  slot: { alignItems: "center", borderTopWidth: 1, borderBottomWidth: 1, paddingTop: 14, paddingBottom: 18 },
  google: {
    minWidth: 240,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 18
  },
  newUser: { minHeight: 32, justifyContent: "center", marginTop: 8, marginBottom: -10 },
  note: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 16 }
});
