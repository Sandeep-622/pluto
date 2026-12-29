import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { layout, radius, textStyle, useTheme } from "@/theme";
import { AppText, Menu, type ViewRef } from "@/ui";

type AccountMenuProps = { name: string; disabled?: boolean; onSignOut: () => void };

function initialsOf(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase()).join("") || "?";
}

export function AccountMenu({ name, disabled = false, onSignOut }: AccountMenuProps) {
  const { colors } = useTheme();
  const trigger = useRef<ViewRef>(null);
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.card, { borderTopColor: colors.line }]}>
      <Pressable
        ref={trigger}
        accessibilityRole="button"
        accessibilityLabel={`Account menu for ${name}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, (pressed || open) && { backgroundColor: colors.surfaceSelectHover }]}
      >
        <View style={[styles.avatar, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <AppText style={styles.initials} maxFontSizeMultiplier={1}>{initialsOf(name)}</AppText>
        </View>
        <AppText variant="strong" numberOfLines={1} style={styles.name}>{name}</AppText>
      </Pressable>
      <Menu
        open={open}
        onClose={() => setOpen(false)}
        anchor={trigger}
        side="top"
        items={[{ key: "sign-out", label: "Sign out", icon: "logout", disabled, onPress: onSignOut }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderTopWidth: 1, marginTop: 14, marginHorizontal: layout.drawerPadding, paddingTop: 12 },
  trigger: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.xl },
  avatar: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  initials: textStyle("medium", 12),
  name: { flex: 1 }
});
