import "./register";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { conversationStore, useConversations } from "@/conversations";
import { openCreateGroup, useUnreadGroups } from "@/groups";
import { useSession } from "@/session/session-context";
import { layout } from "@/theme";
import { ToolsPalette } from "@/tools";
import { Brand, IconButton, useConfirm } from "@/ui";
import { AccountMenu } from "./account-menu";
import { chatLists, type ChatKind } from "./chat-lists";
import { ChatSection } from "./chat-section";
import { useDrawerOpen } from "./drawer-open";
import { DrawerRow } from "./drawer-row";
import { headingButton, SectionHeading, SectionMenu } from "./section-heading";
import { addToSelection, keepListed, toggleInSelection, type Selection } from "./selection";
import { SelectionBar } from "./selection-bar";
import { SyncChats } from "./sync-chats";
import { usePinnedIds } from "./use-pins";

export function DrawerContent({ onClose }: { onClose: () => void }) {
  const { user } = useSession();
  const insets = useSafeAreaInsets();
  const confirm = useConfirm();
  const open = useDrawerOpen();
  const conversations = useConversations((state) => state.conversations);
  const activeId = useConversations((state) => state.activeId);
  const busy = useConversations((state) => state.busy);
  const cloudAvailable = useConversations((state) => state.cloudAvailable);
  const cloudOff = useConversations((state) => state.cloudOff);
  const storageError = useConversations((state) => state.storageError);
  const pinned = usePinnedIds();
  const unread = useUnreadGroups();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [groupsShown, setGroupsShown] = useState(true);
  const [casesShown, setCasesShown] = useState(true);
  const [picked, setPicked] = useState<Selection>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);

  const { groups, cases } = useMemo(() => chatLists(conversations, pinned), [conversations, pinned]);
  const showGroups = cloudAvailable && groups.length > 0;
  const selection = keepListed(picked, conversations);
  const selecting = selection !== null;

  // The rows are memoised, so what they call must stay the same function.
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  }, [onClose]);
  const endSelection = useCallback(() => setPicked(null), []);
  const endRename = useCallback(() => setRenamingId(null), []);
  const select = useCallback((kind: ChatKind, id: string) => setPicked((current) => addToSelection(current, kind, id)), []);
  const press = useCallback((kind: ChatKind, id: string) => {
    if (selecting) return setPicked((current) => toggleInSelection(current, kind, id));
    latestClose.current();
    conversationStore.openConversation(id);
  }, [selecting]);

  if (!open && picked) setPicked(null);
  useEffect(() => {
    // Leaving the rename field saves it.
    if (!open && renamingId) Keyboard.dismiss();
  }, [open, renamingId]);

  function newCase() {
    onClose();
    conversationStore.newCase();
  }

  function newGroup() {
    onClose();
    openCreateGroup();
  }

  async function clearHistory() {
    const confirmed = await confirm({
      title: "Clear history?",
      message: `Delete all saved chats from ${cloudOff ? "this phone" : "your account and this phone"}?${cloudOff ? "" : " You will also leave any study groups you are in."}`,
      confirmLabel: "Delete all",
      danger: true
    });
    if (confirmed) await conversationStore.clearHistory();
  }

  const list = { activeId, pinned, disabled: busy, selection, renamingId, onPress: press, onSelect: select, onRenamed: endRename };
  return (
    <View testID="drawer" style={[styles.column, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.head}>
        {selection ? (
          <SelectionBar selection={selection} unread={unread} disabled={busy} onRename={setRenamingId} onDone={endSelection} onOpenGroupUnread={onClose} />
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Medeula, new case" disabled={busy} onPress={newCase} style={styles.brand}><Brand mark={false} /></Pressable>
        )}
      </View>
      <View style={styles.nav}>
        <DrawerRow icon="plus" label="New case" selected={activeId === null} testID="new-case" onPress={busy ? undefined : newCase} />
        <DrawerRow icon="calculator" label="Tools" testID="open-tools" onPress={() => setToolsOpen(true)} />
      </View>
      <KeyboardAwareScrollView testID="chat-lists" bottomOffset={16} style={styles.lists} showsVerticalScrollIndicator={false}>
        {showGroups ? (
          <>
            <SectionHeading title="Your groups" testID="toggle-groups" expanded={groupsShown} onToggle={() => setGroupsShown(!groupsShown)}>
              <IconButton icon="plus" size={headingButton} iconSize={15} label="Create group" testID="drawer-create-group" disabled={busy} onPress={newGroup} />
              <SectionMenu label="Group options" testID="group-options" items={[{ key: "new", label: "New group", icon: "plus", disabled: busy, onPress: newGroup }]} />
            </SectionHeading>
            {groupsShown ? <ChatSection kind="group" chats={groups} unread={unread} {...list} /> : null}
          </>
        ) : null}
        <SectionHeading title="Your cases" testID="toggle-cases" expanded={casesShown} tight={showGroups && !groupsShown} onToggle={() => setCasesShown(!casesShown)}>
          <SectionMenu
            label="Case options"
            testID="case-options"
            items={[
              { key: "new", label: "New case", icon: "plus", disabled: busy, onPress: newCase },
              { key: "clear", label: "Clear history", icon: "trash", danger: true, disabled: busy || (!conversations.length && !storageError), onPress: () => void clearHistory() }
            ]}
          />
        </SectionHeading>
        {casesShown ? <ChatSection kind="case" chats={cases} {...list} /> : null}
      </KeyboardAwareScrollView>
      <SyncChats disabled={busy} />
      {user ? <AccountMenu name={user.name ?? "Signed in"} disabled={busy} /> : null}
      <ToolsPalette
        open={toolsOpen}
        onClose={() => setToolsOpen(false)}
        onInsert={(text) => {
          onClose();
          conversationStore.insertText(text);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1 },
  head: { height: layout.drawerHeader, justifyContent: "center", marginBottom: 12, paddingHorizontal: layout.drawerPadding },
  brand: { minHeight: layout.touch, justifyContent: "center", alignSelf: "flex-start" },
  nav: { gap: 2 },
  lists: { flex: 1 }
});
