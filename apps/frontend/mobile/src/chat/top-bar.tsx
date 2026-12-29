import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { layout, radius, useTheme } from "@/theme";
import { AppText, Icon, IconButton, ThemeToggle } from "@/ui";

type TopBarProps = {
  title?: string;
  // Sits right after the title, for the chat's three-dot menu.
  titleMenu?: ReactNode;
  onOpenDrawer: () => void;
  // Without a handler the button is shown disabled.
  onCreateGroup?: () => void;
};

export function TopBar({ title, titleMenu, onOpenDrawer, onCreateGroup }: TopBarProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.bar, { borderBottomColor: colors.line }]}>
      <View style={styles.left}>
        <IconButton icon="menu" label="Open navigation" onPress={onOpenDrawer} />
        {title ? <AppText font="medium" numberOfLines={1} accessibilityRole="header" style={styles.title}>{title}</AppText> : null}
        {titleMenu}
      </View>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Create group"
          accessibilityState={{ disabled: !onCreateGroup }}
          disabled={!onCreateGroup}
          onPress={onCreateGroup}
          style={({ pressed }) => [styles.textButton, { opacity: onCreateGroup ? 1 : 0.48 }, pressed && { backgroundColor: colors.surfaceHover }]}
        >
          <Icon name="users" size={17} color={colors.muted} />
          <AppText variant="label" tone="muted">Create Group</AppText>
        </Pressable>
        <ThemeToggle />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: layout.topBar,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 5,
    borderBottomWidth: 1,
    paddingHorizontal: layout.topBarPadding
  },
  left: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flexShrink: 1, lineHeight: 18 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  textButton: { minHeight: layout.touch, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, borderRadius: radius.md }
});
