import { Pressable, StyleSheet, View } from "react-native";
import { radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon } from "@/ui";

type RoleCardProps = { label: string; hint: string; selected: boolean; onPress: () => void };

export function RoleCard({ label, hint, selected, onPress }: RoleCardProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${label}. ${hint}`}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          borderColor: selected ? colors.accent : colors.line,
          backgroundColor: selected ? colors.surfaceActive : pressed ? colors.surfaceHover : colors.surfaceSubtle
        }
      ]}
    >
      <View style={styles.text}>
        <AppText style={styles.label}>{label}</AppText>
        <AppText tone="muted" style={styles.hint}>{hint}</AppText>
      </View>
      {selected ? <Icon name="check" size={15} color={colors.accentHi} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingTop: 13,
    paddingBottom: 12,
    paddingLeft: 14,
    paddingRight: 12
  },
  text: { flex: 1, gap: 3 },
  label: textStyle("semibold", 12),
  hint: textStyle("regular", 10)
});
