import { Pressable, StyleSheet } from "react-native";
import { AppText } from "@/ui";
import { radius, spacing, useTheme } from "@/theme";

type ActionChipProps = {
  label: string;
  accessibilityLabel: string;
  selected?: boolean;
  onPress: () => void;
};

// A 44pt pill for feedback and copy actions under an answer.
export function ActionChip({ label, accessibilityLabel, selected = false, onPress }: ActionChipProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          borderColor: selected ? theme.colors.primary : theme.colors.border,
          backgroundColor: selected ? theme.colors.surface : theme.colors.background,
          opacity: pressed ? 0.8 : 1
        }
      ]}
    >
      <AppText variant="label" tone={selected ? "default" : "muted"}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center"
  }
});
