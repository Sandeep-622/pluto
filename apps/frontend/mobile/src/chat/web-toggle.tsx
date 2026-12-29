import { Pressable, StyleSheet, Switch, View } from "react-native";
import { AppText } from "@/ui";
import { spacing, useTheme } from "@/theme";

type WebToggleProps = {
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
};

// The row is the 44pt touch target. The switch inside it only draws the state.
export function WebToggle({ value, disabled, onChange }: WebToggleProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="Web search"
      accessibilityHint="Web search sends your question to a public web service. Do not include patient details."
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={styles.row}
    >
      <AppText variant="label">Web search</AppText>
      <View pointerEvents="none">
        <Switch
          value={value}
          disabled={disabled}
          onValueChange={onChange}
          trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  }
});
