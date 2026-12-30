import { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { conversationStore, useConversations } from "@/conversations";
import { layout, useTheme } from "@/theme";
import { AppText, Icon } from "@/ui";

// Offers to copy chats that exist only on this phone to the account.
export function SyncChats({ disabled }: { disabled: boolean }) {
  const { colors } = useTheme();
  const count = useConversations((state) => (state.cloudAvailable ? state.pendingImport.length : 0));
  const [syncing, setSyncing] = useState(false);
  if (count === 0) return null;
  const inactive = disabled || syncing;

  async function sync() {
    setSyncing(true);
    await conversationStore.importLocalChats();
    setSyncing(false);
  }

  return (
    <Pressable
      testID="sync-chats"
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: syncing }}
      disabled={inactive}
      onPress={() => void sync()}
      style={({ pressed }) => [styles.button, { opacity: inactive ? 0.48 : pressed ? 0.7 : 1 }]}
    >
      <Icon name="check" size={14} color={colors.muted} />
      <AppText variant="caption" tone="muted" style={styles.label}>
        {syncing ? "Syncing local chats..." : `Sync ${count} local ${count === 1 ? "chat" : "chats"} to cloud`}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: layout.touch, flexDirection: "row", alignItems: "center", gap: 7, marginTop: 8, marginHorizontal: layout.drawerPadding, paddingHorizontal: 3 },
  label: { flex: 1 }
});
