import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import Svg, { Rect } from "react-native-svg";
import { fonts, layout, radius, useTheme } from "@/theme";
import { AppText, Icon, Notice, type IconName } from "@/ui";
import { OnlyBooksToggle } from "./only-books-toggle";
import { MAX_QUESTION_LENGTH } from "./request";

const countFrom = 1600;

type ComposerProps = {
  busy: boolean;
  includeWeb: boolean;
  onIncludeWebChange: (value: boolean) => void;
  onSend: (question: string) => void;
  onStop: () => void;
  // Without a handler the button is shown disabled.
  onAttach?: () => void;
  onOpenTools?: () => void;
  notice?: string;
  onDismissNotice?: () => void;
};

export function Composer({ busy, includeWeb, onIncludeWebChange, onSend, onStop, onAttach, onOpenTools, notice, onDismissNotice }: ComposerProps) {
  const { colors, scheme, shadows } = useTheme();
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const question = draft.trim();

  function submit() {
    if (busy || !question) return;
    setDraft("");
    onSend(question);
  }

  return (
    <View style={styles.area}>
      {notice ? <View style={styles.notice}><Notice message={notice} onDismiss={onDismissNotice} /></View> : null}
      <View
        style={[
          styles.composer,
          {
            backgroundColor: colors.surface,
            borderColor: focused ? colors.focusBorder : colors.lineStrong,
            boxShadow: focused ? shadows.composerFocus : shadows.card
          }
        ]}
      >
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable={!busy}
          multiline
          maxLength={MAX_QUESTION_LENGTH}
          maxFontSizeMultiplier={1.4}
          placeholder="What would you like to understand?"
          placeholderTextColor={colors.placeholder}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          keyboardAppearance={scheme}
          testID="composer-input"
          accessibilityLabel="Your medical book question"
          style={[styles.input, { color: colors.ink }]}
        />
        <View style={styles.sendControls}>
          {draft.length > countFrom ? (
            <AppText variant="mono" tone="muted">{`${draft.length}/${MAX_QUESTION_LENGTH}`}</AppText>
          ) : null}
          {busy ? <StopButton onPress={onStop} /> : question ? <SendButton onPress={submit} /> : null}
        </View>
      </View>
      <View style={styles.below}>
        <Pill icon="paperclip" label="Attach" accessibilityLabel="Attach document" onPress={busy ? undefined : onAttach} />
        <Pill icon="calculator" label="Tools" accessibilityLabel="Tools" onPress={busy ? undefined : onOpenTools} />
        <View style={styles.spacer} />
        <OnlyBooksToggle value={!includeWeb} disabled={busy} onChange={(onlyBooks) => onIncludeWebChange(!onlyBooks)} />
      </View>
    </View>
  );
}

function SendButton({ onPress }: { onPress: () => void }) {
  const { colors, shadows } = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(140)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send question"
        onPress={onPress}
        style={({ pressed }) => [styles.send, { backgroundColor: pressed ? colors.accentDeep : colors.accentSolid, boxShadow: pressed ? undefined : shadows.keyAccent }]}
      >
        <Icon name="arrow" color={colors.onAccent} />
      </Pressable>
    </Animated.View>
  );
}

function StopButton({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Stop response"
      onPress={onPress}
      style={({ pressed }) => [styles.send, { backgroundColor: colors.ink, transform: [{ scale: pressed ? 0.94 : 1 }] }]}
    >
      <Svg width={20} height={20} viewBox="0 0 20 20" accessible={false}>
        <Rect x={5.5} y={5.5} width={9} height={9} rx={2.25} fill={colors.paper} />
      </Svg>
    </Pressable>
  );
}

type PillProps = { icon: IconName; label: string; accessibilityLabel: string; onPress?: () => void };

function Pill({ icon, label, accessibilityLabel, onPress }: PillProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, { opacity: onPress ? 1 : 0.48 }, pressed && { backgroundColor: colors.surfaceHover }]}
    >
      <Icon name={icon} size={14} color={colors.muted} />
      <AppText variant="label" tone="muted">{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  area: { width: "100%", maxWidth: layout.contentMaxWidth + layout.chatPadding * 2, alignSelf: "center", paddingHorizontal: layout.chatPadding, paddingTop: 8, paddingBottom: 12 },
  notice: { marginBottom: 8 },
  composer: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.composer,
    paddingVertical: 8,
    paddingLeft: 20,
    paddingRight: 8
  },
  input: {
    flex: 1,
    maxHeight: 150,
    paddingVertical: 6,
    paddingHorizontal: 0,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 20,
    includeFontPadding: false,
    textAlignVertical: "center"
  },
  sendControls: { flexDirection: "row", alignItems: "center", alignSelf: "flex-end", gap: 8 },
  send: { width: layout.touch, height: layout.touch, alignItems: "center", justifyContent: "center", borderRadius: radius.xl },
  below: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8, paddingHorizontal: 6 },
  spacer: { flex: 1 },
  pill: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10, borderRadius: radius.lg }
});
