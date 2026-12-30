import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useConversations } from "@/conversations";
import { useSession } from "@/session/session-context";
import { layout, radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon, Popover, useConfirm, type ViewRef } from "@/ui";
import { useDrawerWidth } from "./drawer-width";
import { ThemeChoice } from "./theme-choice";

function initialsOf(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase()).join("") || "?";
}

export function AccountMenu({ name, disabled }: { name: string; disabled: boolean }) {
  const { colors } = useTheme();
  const { signOut } = useSession();
  const confirm = useConfirm();
  const width = useDrawerWidth() - 2 * layout.drawerPadding;
  const unsynced = useConversations((state) => state.pendingImport.length);
  const trigger = useRef<ViewRef>(null);
  const [open, setOpen] = useState(false);

  // Signing out erases the phone's copy, which for these chats is the only one.
  async function leave() {
    setOpen(false);
    const safe = unsynced === 0 || await confirm({
      title: "Sign out?",
      message: `${unsynced === 1 ? "1 chat is" : `${unsynced} chats are`} saved only on this phone and will be deleted. Sync first to keep ${unsynced === 1 ? "it" : "them"}.`,
      confirmLabel: "Sign out",
      danger: true
    });
    if (safe) await signOut();
  }

  return (
    <View style={[styles.card, { borderTopColor: colors.line }]}>
      <Pressable
        ref={trigger}
        testID="account-menu"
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
      <Popover open={open} onClose={() => setOpen(false)} anchor={trigger} side="top" width={width}>
        <View style={styles.menu}>
          <ThemeChoice />
          <Pressable
            testID="sign-out"
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => void leave()}
            style={({ pressed }) => [styles.signOut, { backgroundColor: pressed ? colors.surfaceSelectHover : colors.surfaceSelect, opacity: disabled ? 0.48 : 1 }]}
          >
            <Icon name="logout" size={14} />
            <AppText style={styles.signOutText}>Sign out</AppText>
          </Pressable>
        </View>
      </Popover>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderTopWidth: 1, marginTop: 14, marginHorizontal: layout.drawerPadding, paddingTop: 12 },
  trigger: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.xl },
  avatar: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  initials: textStyle("medium", 12),
  name: { flex: 1 },
  menu: { gap: 6, padding: 3 },
  signOutText: textStyle("medium", 10, 1.5),
  signOut: { minHeight: layout.touch, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 9, borderRadius: 5 }
});
