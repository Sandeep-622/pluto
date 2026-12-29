import { Pressable, StyleSheet, View } from "react-native";
import { radius, spacing, useTheme } from "@/theme";
import { AppText } from "@/ui";

type OptionRowProps = {
  label: string;
  hint?: string;
  selected: boolean;
  onPress: () => void;
};

// One choice in a single-select group. The radio role and checked state let screen readers announce the selection.
export function OptionRow({ label, hint, selected, onPress }: OptionRowProps) {
  const theme = useTheme();
  const borderColor = selected ? theme.colors.primary : theme.colors.border;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: selected ? theme.colors.surface : theme.colors.background, borderColor, opacity: pressed ? 0.85 : 1 }
      ]}
    >
      <View style={styles.text}>
        <AppText variant="label">{label}</AppText>
        {hint ? <AppText variant="caption" tone="muted">{hint}</AppText> : null}
      </View>
      <View style={[styles.indicator, { borderColor }]}>
        {selected ? <View style={[styles.dot, { backgroundColor: theme.colors.primary }]} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md
  },
  text: { flex: 1, gap: spacing.xs },
  indicator: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 5 }
});
