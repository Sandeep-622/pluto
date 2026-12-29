import { Pressable, StyleSheet, View } from "react-native";
import type { Conversation } from "@pluto/shared/history";
import { useConversations } from "@/conversations";
import { layout, radius, useTheme } from "@/theme";
import { AppText, Icon, IconButton, ThemeToggle } from "@/ui";
import { chatSlots } from "./slots";

export function TopBar({ conversation, onOpenDrawer }: { conversation: Conversation | undefined; onOpenDrawer: () => void }) {
  const busy = useConversations((state) => state.busy);
  const cloudAvailable = useConversations((state) => state.cloudAvailable);
  const { GroupActions, TitleMenu, onCreateGroup } = chatSlots;
  const isGroup = conversation?.type === "group";
  const { colors } = useTheme();
  return (
    <View style={[styles.bar, { borderBottomColor: colors.line }]}>
      <View style={styles.left}>
        <View style={styles.menu}><IconButton icon="menu" label="Open navigation" testID="open-navigation" onPress={onOpenDrawer} /></View>
        {conversation ? (
          <>
            <AppText font="medium" numberOfLines={1} accessibilityRole="header" testID="chat-title" style={styles.title}>{conversation.title}</AppText>
            {TitleMenu ? <TitleMenu conversation={conversation} disabled={busy} /> : null}
          </>
        ) : null}
      </View>
      <View style={styles.actions}>
        {isGroup ? (GroupActions ? <GroupActions conversation={conversation} /> : null) : cloudAvailable ? <CreateGroupButton disabled={busy || !onCreateGroup} onPress={onCreateGroup} /> : null}
        <ThemeToggle />
      </View>
    </View>
  );
}

function CreateGroupButton({ disabled, onPress }: { disabled: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Create Group"
      accessibilityState={{ disabled }}
      testID="create-group"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.textButton, { opacity: disabled ? 0.48 : 1 }, pressed && { backgroundColor: colors.surfaceHover }]}
    >
      <Icon name="users" size={17} color={colors.muted} />
      <AppText variant="label" tone="muted">Create Group</AppText>
    </Pressable>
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
  // The icon lines up with the text column. Its touch area reaches past it on both sides.
  menu: { marginHorizontal: -9 },
  title: { flexShrink: 1, lineHeight: 18 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  textButton: { minHeight: layout.touch, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, borderRadius: radius.md }
});
