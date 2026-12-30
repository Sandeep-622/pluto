import { memo, useState } from "react";
import { Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import type { Field } from "@pluto/shared/calculators/types";
import { fonts, radius, textStyle, useTheme } from "@/theme";
import { AppText } from "@/ui";
import { canBeNegative, cleanNumber, numberText, usesDecimalComma } from "./calculation";
import { CheckToggle } from "./check-toggle";
import { DateField } from "./date-field";

type ToolFieldProps = {
  field: Field;
  value: string;
  // Must be stable, so that typing in one field does not redraw the others.
  onChange: (key: string, value: string) => void;
  onFocus?: () => void;
};

export const ToolField = memo(function ToolField({ field, value, onChange, onFocus }: ToolFieldProps) {
  const { colors } = useTheme();
  const testID = `tool-field-${field.key}`;

  if (field.type === "check") {
    const on = value === "1";
    return (
      <View style={[styles.check, on ? { borderColor: colors.chipActiveBorder, backgroundColor: colors.surfaceActive } : { borderColor: colors.line }]}>
        <AppText style={[styles.checkLabel, { color: on ? colors.ink : colors.copy }]}>{field.label}</AppText>
        {(field.points ?? 1) > 1 ? <AppText variant="mono" tone="accent">{`+${field.points}`}</AppText> : null}
        <CheckToggle label={field.label} value={on} onChange={(next) => onChange(field.key, next ? "1" : "")} testID={testID} />
      </View>
    );
  }

  return (
    <View style={styles.field}>
      <AppText style={styles.label} tone="soft">{field.label}</AppText>
      {field.type === "select" ? (
        <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={field.label}>
          {field.options.map((option, index) => (
            <Option
              key={option.label}
              label={option.label}
              field={field.label}
              selected={value === String(index)}
              onPress={() => onChange(field.key, String(index))}
              testID={`${testID}-${index}`}
            />
          ))}
        </View>
      ) : field.type === "date" ? (
        <DateField label={field.label} value={value} onChange={(next) => onChange(field.key, next)} onFocus={onFocus} testID={testID} />
      ) : (
        <NumberInput label={field.label} unit={field.unit} value={value} onChange={(next) => onChange(field.key, next)} onFocus={onFocus} testID={testID} />
      )}
    </View>
  );
});

type OptionProps = { label: string; field: string; selected: boolean; onPress: () => void; testID: string };

function Option({ label, field, selected, onPress, testID }: OptionProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityHint={field}
      accessibilityState={{ checked: selected }}
      hitSlop={3}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        selected
          ? { borderColor: colors.accent, backgroundColor: colors.surfaceActive }
          : { borderColor: colors.lineStrong, backgroundColor: pressed ? colors.surfaceHover : colors.surface }
      ]}
    >
      <AppText style={[styles.optionText, { color: selected ? colors.accentText : colors.copy }]}>{label}</AppText>
    </Pressable>
  );
}

const decimalComma = usesDecimalComma();
const signedKeyboard = Platform.OS === "ios" ? "numbers-and-punctuation" : "numeric";

type NumberInputProps = { label: string; unit?: string; value: string; onChange: (value: string) => void; onFocus?: () => void; testID: string };

function NumberInput({ label, unit, value, onChange, onFocus, testID }: NumberInputProps) {
  const { colors, scheme, shadows } = useTheme();
  const [focused, setFocused] = useState(false);
  // The text as typed, and the value it stood for. It is shown until the value changes elsewhere or typing ends, when the
  // box shows the number that is used.
  const [typed, setTyped] = useState({ text: value, value });
  const shown = focused && typed.value === value ? typed.text : value;
  return (
    <View
      style={[styles.input, { backgroundColor: colors.surface, borderColor: focused ? colors.chipActiveBorder : colors.lineStrong, boxShadow: focused ? shadows.focus : undefined }]}
    >
      <TextInput
        testID={testID}
        accessibilityLabel={unit ? `${label}, ${unit}` : label}
        value={shown}
        onChangeText={(text) => {
          const next = cleanNumber(text, decimalComma);
          setTyped({ text: numberText(text, next), value: next });
          onChange(next);
        }}
        onFocus={() => {
          setTyped({ text: value, value });
          setFocused(true);
          onFocus?.();
        }}
        onBlur={() => setFocused(false)}
        keyboardType={canBeNegative(label) ? signedKeyboard : "decimal-pad"}
        returnKeyType="done"
        keyboardAppearance={scheme}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        maxFontSizeMultiplier={1.4}
        style={[styles.inputText, { color: colors.ink }]}
      />
      {unit ? <AppText style={styles.unit} tone="faint" accessible={false}>{unit}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 7 },
  label: textStyle("medium", 12, 1.5),
  check: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: radius.md, paddingVertical: 8, paddingRight: 8, paddingLeft: 12 },
  checkLabel: { flex: 1, ...textStyle("regular", 13, 1.5) },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  option: { maxWidth: "100%", borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  optionText: textStyle("regular", 12, 1.5),
  input: { width: "100%", maxWidth: 260, minHeight: 40, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12 },
  inputText: { flex: 1, minHeight: 38, paddingVertical: 0, paddingHorizontal: 0, fontFamily: fonts.regular, fontSize: 14, includeFontPadding: false },
  unit: textStyle("regular", 12, 1.5)
});
