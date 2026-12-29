import { useCallback } from "react";
import { leaveRoom } from "@pluto/shared/chats-api";
import { conversationStore } from "@/conversations";
import { useSession } from "@/session/session-context";
import { useConfirm } from "@/ui";

// Stand-ins for `copyGroupInvite` and `useLeaveGroup` from @/groups, with the same types. Re-export those here once they
// are in this branch. While copyGroupInvite is null, the menus leave out "Invite members".

export const copyGroupInvite: ((id: string) => Promise<boolean>) | null = null;

export function useLeaveGroup(): (id: string) => Promise<void> {
  const confirm = useConfirm();
  const { token } = useSession();
  return useCallback(async (id) => {
    if (!token || !await confirm({ title: "Leave this study group?", confirmLabel: "Leave group", danger: true })) return;
    if (await leaveRoom(token, id)) conversationStore.dropConversation(id);
    else conversationStore.setError("Could not leave this group.");
  }, [confirm, token]);
}
