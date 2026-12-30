import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { fonts, radius, useTheme } from "@/theme";
import { dateHint, datePartOrder, dateTextOf, dateValueOf, formatDateText } from "./date-value";

type DateFieldProps = {
  label: string;
  // "YYYY-MM-DD", or "" when there is no complete date.
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  testID: string;
};

const order = datePartOrder();
const hint = dateHint(order);

// A typed date that adds its own slashes. There is no picker, so it needs no native module.
export function DateField({ label, value, onChange, onFocus, testID }: DateFieldProps) {
  const { colors, scheme, shadows } = useTheme();
  const [draft, setDraft] = useState(() => ({ seen: value, text: dateTextOf(value, order) }));
  const [focused, setFocused] = useState(false);

  // A value set from outside replaces the text. One that only echoes what was typed leaves it alone.
  if (draft.seen !== value) {
    setDraft({ seen: value, text: dateValueOf(draft.text, order) === value ? draft.text : dateTextOf(value, order) });
  }

  function type(typed: string) {
    const text = formatDateText(typed, draft.text, order);
    setDraft({ seen: draft.seen, text });
    const next = dateValueOf(text, order);
    if (next !== value) onChange(next);
  }

  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: focused ? colors.chipActiveBorder : colors.lineStrong, boxShadow: focused ? shadows.focus : undefined }]}>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        accessibilityHint={hint}
        value={draft.text}
        onChangeText={type}
        onFocus={() => {
          setFocused(true);
          onFocus?.();
        }}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        returnKeyType="done"
        keyboardAppearance={scheme}
        placeholder={hint}
        placeholderTextColor={colors.faint}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        maxFontSizeMultiplier={1.4}
        style={[styles.input, { color: colors.ink }]}
      />
    </View>
  );
}

// The padding is on the box: Android scrolls it out of view when it belongs to the input itself.
const styles = StyleSheet.create({
  box: { width: "100%", maxWidth: 260, minHeight: 40, justifyContent: "center", borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12 },
  input: { minHeight: 38, paddingVertical: 0, paddingHorizontal: 0, fontFamily: fonts.regular, fontSize: 14, includeFontPadding: false }
});
