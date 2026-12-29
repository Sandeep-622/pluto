import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { conversationStore, useConversations } from "@/conversations";
import { useSession } from "@/session/session-context";
import { layout } from "@/theme";
import { AppText, Brand } from "@/ui";
import { AccountMenu } from "./account-menu";
import { DrawerRow } from "./drawer-row";

type DrawerContentProps = { onClose: () => void; onOpenTools?: () => void };

export function DrawerContent({ onClose, onOpenTools }: DrawerContentProps) {
  const { user, signOut } = useSession();
  const insets = useSafeAreaInsets();
  const conversations = useConversations((state) => state.conversations);
  const activeId = useConversations((state) => state.activeId);
  const busy = useConversations((state) => state.busy);
  const choose = (open: () => void) => busy ? undefined : () => {
    onClose();
    open();
  };
  return (
    <View style={[styles.column, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.head}><Brand mark={false} /></View>
      <View style={styles.nav}>
        <DrawerRow icon="plus" label="New case" selected={activeId === null} testID="new-case" onPress={choose(conversationStore.newCase)} />
        <DrawerRow icon="calculator" label="Tools" onPress={onOpenTools} />
      </View>
      <ScrollView style={styles.lists} showsVerticalScrollIndicator={false}>
        <AppText variant="label" tone="muted" style={styles.heading}>Your cases</AppText>
        {conversations.map((item) => (
          <DrawerRow key={item.id} label={item.title} selected={item.id === activeId} testID={`chat-${item.id}`} onPress={choose(() => conversationStore.openConversation(item.id))} />
        ))}
      </ScrollView>
      {user ? <AccountMenu name={user.name ?? "Signed in"} disabled={busy} onSignOut={() => void signOut()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1 },
  head: { height: layout.drawerHeader, justifyContent: "center", marginBottom: 12, paddingHorizontal: layout.drawerPadding },
  nav: { gap: 2 },
  lists: { flex: 1, marginTop: 12 },
  heading: { paddingHorizontal: layout.drawerPadding, marginBottom: 6 }
});
