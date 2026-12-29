import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSession } from "@/session/session-context";
import { layout } from "@/theme";
import { Brand } from "@/ui";
import { AccountMenu } from "./account-menu";
import { DrawerRow } from "./drawer-row";

type DrawerContentProps = {
  newChatSelected: boolean;
  busy: boolean;
  onNewChat: () => void;
  onOpenTools?: () => void;
};

export function DrawerContent({ newChatSelected, busy, onNewChat, onOpenTools }: DrawerContentProps) {
  const { user, signOut } = useSession();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.column, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.head}><Brand mark={false} /></View>
      <View style={styles.nav}>
        <DrawerRow icon="plus" label="New case" selected={newChatSelected} onPress={busy ? undefined : onNewChat} />
        <DrawerRow icon="calculator" label="Tools" onPress={onOpenTools} />
      </View>
      {/* The groups and cases lists go here. use-conversation-history.ts already loads, renames and deletes chats. */}
      <ScrollView style={styles.lists} showsVerticalScrollIndicator={false} />
      {user ? <AccountMenu name={user.name ?? "Signed in"} disabled={busy} onSignOut={() => void signOut()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1 },
  head: { height: layout.drawerHeader, justifyContent: "center", marginBottom: 12, paddingHorizontal: layout.drawerPadding },
  nav: { gap: 2 },
  lists: { flex: 1 }
});
