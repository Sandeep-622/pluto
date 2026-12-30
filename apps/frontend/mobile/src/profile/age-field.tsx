import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { ageBandOptions, type AgeBand } from "@pluto/shared/contract";
import { layout, radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon, Sheet } from "@/ui";

type AgeFieldProps = { value: AgeBand | null; onChange: (value: AgeBand) => void };

const placeholder = "Select your age range";

// Stands in for the web's native select: the field shows the choice and a sheet lists the options.
export function AgeField({ value, onChange }: AgeFieldProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const chosen = ageBandOptions.find((option) => option.value === value)?.label;
  return (
    <View style={styles.field}>
      <AppText style={styles.label}>Age range</AppText>
      <Pressable
        accessibilityRole="combobox"
        accessibilityLabel={`Age range. ${chosen ?? placeholder}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={[styles.select, { borderColor: colors.line, backgroundColor: colors.surfaceSubtle }]}
      >
        <AppText style={styles.value} tone={chosen ? "default" : "muted"}>{chosen ?? placeholder}</AppText>
        <View style={styles.chevron}><Icon name="chevron" size={14} color={colors.muted} /></View>
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title="Age range">
        <ScrollView accessibilityRole="radiogroup" showsVerticalScrollIndicator={false}>
          {ageBandOptions.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: option.value === value }}
              onPress={() => {
                onChange(option.value);
                setOpen(false);
              }}
              style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.surfaceHover }]}
            >
              <AppText style={styles.value}>{option.label}</AppText>
              {option.value === value ? <Icon name="check" size={16} color={colors.accentHi} /> : null}
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 7, marginBottom: 20 },
  label: textStyle("semibold", 11),
  select: { minHeight: layout.touch, flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12 },
  value: { ...textStyle("regular", 16, 1.4), flex: 1 },
  chevron: { transform: [{ rotate: "90deg" }] },
  option: { minHeight: 48, flexDirection: "row", alignItems: "center", borderRadius: radius.md, paddingHorizontal: 8 }
});
