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
    <View style={[styles.bar, isGroup && styles.groupBar, { borderBottomColor: colors.line }]}>
      <View style={styles.left}>
        <IconButton icon="menu" label="Open navigation" testID="open-navigation" onPress={onOpenDrawer} />
        {conversation ? (
          <>
            <AppText font="medium" numberOfLines={1} accessibilityRole="header" testID="chat-title" style={styles.title}>{conversation.title}</AppText>
            {TitleMenu ? <TitleMenu conversation={conversation} disabled={busy} /> : null}
          </>
        ) : null}
      </View>
      <View style={[styles.actions, isGroup && styles.groupActions]}>
        {isGroup ? (GroupActions ? <GroupActions conversation={conversation} /> : null) : cloudAvailable ? <CreateGroupButton disabled={busy || !onCreateGroup} onPress={onCreateGroup} /> : null}
        <ThemeToggle />
      </View>
    </View>
  );
}

const useNeverOpen = () => false;

function CreateGroupButton({ disabled, onPress }: { disabled: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  // The slot is filled before the first render and never changes, so this is always the same hook.
  const useCreating = chatSlots.useCreatingGroup ?? useNeverOpen;
  const open = useCreating();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Create Group"
      accessibilityState={{ disabled, expanded: open }}
      testID="create-group"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.textButton, { opacity: disabled ? 0.48 : 1 }, (pressed || open) && { backgroundColor: colors.surfaceHover }]}
    >
      <Icon name="users" size={17} color={open ? colors.ink : colors.muted} />
      {/* Stays small, or large text would leave no room for the chat's title. */}
      <AppText variant="label" tone={open ? "default" : "muted"} maxFontSizeMultiplier={1}>Create Group</AppText>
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
  groupBar: { paddingHorizontal: 12 },
  left: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flexShrink: 1, lineHeight: 18 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  groupActions: { gap: 2 },
  textButton: { minHeight: layout.touch, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, borderRadius: radius.md }
});
