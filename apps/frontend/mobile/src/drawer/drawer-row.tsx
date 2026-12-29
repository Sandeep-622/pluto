import { Pressable, StyleSheet } from "react-native";
import { layout, radius, useTheme } from "@/theme";
import { AppText, Icon, type IconName } from "@/ui";

type DrawerRowProps = {
  icon: IconName;
  label: string;
  selected?: boolean;
  // Without a handler the row is shown disabled.
  onPress?: () => void;
};

export function DrawerRow({ icon, label, selected = false, onPress }: DrawerRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { opacity: onPress ? 1 : 0.48 },
        pressed && { backgroundColor: colors.surfaceHover },
        selected && { backgroundColor: colors.sidebarSelected }
      ]}
    >
      <Icon name={icon} size={17} color={selected ? colors.ink : colors.copy} />
      <AppText variant="row" tone={selected ? "default" : "soft"}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: layout.touch,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: layout.drawerRowInset,
    paddingHorizontal: 13,
    borderRadius: radius.md
  }
});
