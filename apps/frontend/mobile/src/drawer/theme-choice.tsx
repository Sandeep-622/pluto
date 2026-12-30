import { Pressable, StyleSheet, View } from "react-native";
import { layout, radius, useTheme, useThemePreference, type ThemePreference } from "@/theme";
import { AppText } from "@/ui";

const choices: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" }
];

export function ThemeChoice() {
  const { colors } = useTheme();
  const { preference, setPreference } = useThemePreference();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={styles.row}>
      {choices.map(({ value, label }) => {
        const checked = value === preference;
        return (
          <Pressable
            key={value}
            testID={`theme-${value}`}
            accessibilityRole="radio"
            accessibilityLabel={`${label} theme`}
            accessibilityState={{ checked }}
            onPress={() => setPreference(value)}
            style={({ pressed }) => [styles.choice, pressed && { backgroundColor: colors.surfaceHover }, checked && { backgroundColor: colors.surfaceSelect }]}
          >
            <AppText variant="caption" font={checked ? "medium" : "regular"} tone={checked ? "default" : "copy"} numberOfLines={1}>{label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 2 },
  choice: { flex: 1, minHeight: layout.touch, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderRadius: radius.sm }
});
