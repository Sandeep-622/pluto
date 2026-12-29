import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button } from "@/ui";
import { radius, spacing, useTheme } from "@/theme";
import { MAX_QUESTION_LENGTH } from "./request";
import { WebToggle } from "./web-toggle";

const COUNT_FROM = 1600;

type ComposerProps = {
  busy: boolean;
  includeWeb: boolean;
  onIncludeWebChange: (value: boolean) => void;
  onSend: (question: string) => void;
  onStop: () => void;
};

export function Composer({ busy, includeWeb, onIncludeWebChange, onSend, onStop }: ComposerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState("");
  const trimmed = draft.trim();
  const canSend = !busy && trimmed.length > 0;

  function submit() {
    if (!canSend) return;
    setDraft("");
    onSend(trimmed);
  }

  return (
    <View style={[styles.composer, { backgroundColor: theme.colors.background, borderTopColor: theme.colors.border, paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
      <WebToggle value={includeWeb} disabled={busy} onChange={onIncludeWebChange} />
      <View style={styles.inputRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          multiline
          maxLength={MAX_QUESTION_LENGTH}
          placeholder="What would you like to understand?"
          placeholderTextColor={theme.colors.textMuted}
          accessibilityLabel="Your question"
          style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
        />
        {busy ? (
          <Button variant="secondary" title="Stop" accessibilityLabel="Stop the answer" onPress={onStop} />
        ) : (
          <Button title="Send" accessibilityLabel="Send question" disabled={!canSend} onPress={submit} />
        )}
      </View>
      {draft.length > COUNT_FROM && (
        <AppText variant="caption" tone="muted" style={styles.count}>{`${draft.length}/${MAX_QUESTION_LENGTH}`}</AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  composer: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth
  },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: "top"
  },
  count: { alignSelf: "flex-end" }
});
