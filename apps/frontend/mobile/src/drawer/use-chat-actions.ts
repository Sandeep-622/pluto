import { useState } from "react";
import { conversationStore } from "@/conversations";
import { markGroupUnread } from "@/groups";
import { useConfirm, type MenuItem } from "@/ui";
import { copyGroupInvite, useLeaveGroup } from "./group-actions";
import { allPinned } from "./pins";
import type { ChatAction } from "./selection";
import { togglePins, usePinnedIds } from "./use-pins";

const copiedForMs = 1500;

type ChatActionsOptions = {
  ids: string[];
  actions: ChatAction[];
  // Every chosen group already shows its dot.
  unread?: boolean;
  onRename: () => void;
  // Runs once an action is really taken, not when its confirmation is cancelled.
  onDone?: () => void;
  // Marking the open group as unread shows New case with its keyboard, so the drawer has to make way.
  onOpenGroupUnread?: () => void;
  // Set by a menu that stays open to say the invite link was copied.
  closeMenu?: () => void;
};

// The menu rows shared by the open chat's title menu and the drawer's selection bar.
export function useChatActions({ ids, actions, unread = false, onRename, onDone, onOpenGroupUnread, closeMenu }: ChatActionsOptions): MenuItem[] {
  const confirm = useConfirm();
  const leaveGroup = useLeaveGroup();
  const pinned = usePinnedIds();
  const [copied, setCopied] = useState(false);

  function run(action: () => void) {
    onDone?.();
    action();
  }

  function markUnread() {
    const { activeId } = conversationStore.getState();
    if (activeId && ids.includes(activeId)) onOpenGroupUnread?.();
    ids.forEach(markGroupUnread);
  }

  async function invite() {
    onDone?.();
    const done = await copyGroupInvite?.(ids[0]);
    if (!closeMenu) return;
    if (!done) return closeMenu();
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      closeMenu();
    }, copiedForMs);
  }

  async function remove() {
    const title = ids.length === 1 ? "Delete this chat?" : `Delete ${ids.length} chats?`;
    if (await confirm({ title, confirmLabel: "Delete", danger: true })) run(() => ids.forEach((id) => void conversationStore.deleteConversation(id)));
  }

  const items: Record<ChatAction, Omit<MenuItem, "key">> = {
    invite: { label: copied ? "Link copied!" : "Invite members", icon: copied ? "check" : "link", keepOpen: closeMenu !== undefined, onPress: () => void invite() },
    pin: { label: allPinned(ids, pinned) ? "Unpin" : "Pin", icon: "pin", onPress: () => run(() => togglePins(ids)) },
    rename: { label: "Rename", icon: "edit", onPress: () => run(onRename) },
    unread: { label: "Mark as unread", icon: "chat", disabled: unread, onPress: () => run(markUnread) },
    leave: { label: "Leave group", icon: "logout", danger: true, onPress: () => void leaveGroup(ids[0]) },
    delete: { label: "Delete", icon: "trash", danger: true, onPress: () => void remove() }
  };
  return actions.filter((key) => key !== "invite" || copyGroupInvite).map((key) => ({ key, ...items[key] }));
}
