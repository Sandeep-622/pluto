import { useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { fonts, radius, useTheme } from "@/theme";
import { AppText, type InputRef } from "@/ui";
import { dateValueOf, datePartOrder, datePartsOf, isPartFull, partLength, type DatePart, type DateParts } from "./date-value";

type DateFieldProps = {
  label: string;
  // "YYYY-MM-DD", or "" when there is no complete date.
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  testID: string;
};

const order = datePartOrder();
const hints: Record<DatePart, string> = { day: "dd", month: "mm", year: "yyyy" };

// Day, month and year boxes that read as one date input. There is no picker, so it needs no native module.
export function DateField({ label, value, onChange, onFocus, testID }: DateFieldProps) {
  const { colors, scheme, shadows } = useTheme();
  const [draft, setDraft] = useState<{ seen: string; parts: DateParts }>(() => ({ seen: value, parts: datePartsOf(value) }));
  const [focused, setFocused] = useState<DatePart | null>(null);
  const inputs = useRef<Partial<Record<DatePart, InputRef | null>>>({});

  // A value set from outside replaces the boxes. One that only echoes what was typed leaves them alone.
  if (draft.seen !== value) {
    setDraft({ seen: value, parts: dateValueOf(draft.parts) === value ? draft.parts : datePartsOf(value) });
  }

  function type(part: DatePart, text: string) {
    const digits = text.replace(/\D/g, "").slice(0, partLength[part]);
    const parts = { ...draft.parts, [part]: digits };
    setDraft({ seen: draft.seen, parts });
    const next = dateValueOf(parts);
    if (next !== value) onChange(next);
    const following = order[order.indexOf(part) + 1];
    if (following && digits.length > draft.parts[part].length && isPartFull(part, digits)) inputs.current[following]?.focus();
  }

  function stepBack(part: DatePart) {
    const previous = order[order.indexOf(part) - 1];
    if (previous && !draft.parts[part]) inputs.current[previous]?.focus();
  }

  return (
    <View
      testID={testID}
      style={[styles.box, { backgroundColor: colors.surface, borderColor: focused ? colors.chipActiveBorder : colors.lineStrong, boxShadow: focused ? shadows.focus : undefined }]}
    >
      {order.map((part, index) => (
        <View key={part} style={styles.part}>
          {index > 0 ? <AppText tone="faint" accessible={false}>/</AppText> : null}
          <TextInput
            ref={(input) => {
              inputs.current[part] = input;
            }}
            testID={`${testID}-${part}`}
            accessibilityLabel={`${label}, ${part}`}
            value={draft.parts[part]}
            onChangeText={(text) => type(part, text)}
            onKeyPress={({ nativeEvent }) => {
              if (nativeEvent.key === "Backspace") stepBack(part);
            }}
            onFocus={() => {
              setFocused(part);
              onFocus?.();
            }}
            onBlur={() => setFocused((current) => (current === part ? null : current))}
            keyboardType="number-pad"
            keyboardAppearance={scheme}
            maxLength={partLength[part]}
            selectTextOnFocus
            placeholder={hints[part]}
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            cursorColor={colors.accent}
            maxFontSizeMultiplier={1.4}
            style={[styles.input, part === "year" ? styles.year : styles.short, { color: colors.ink }]}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: "flex-start", minHeight: 40, flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 8 },
  part: { flexDirection: "row", alignItems: "center" },
  input: { minHeight: 38, paddingVertical: 0, paddingHorizontal: 4, textAlign: "center", fontFamily: fonts.regular, fontSize: 14, includeFontPadding: false },
  short: { minWidth: 36 },
  year: { minWidth: 52 }
});
