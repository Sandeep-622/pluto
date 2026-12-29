/*
 * Study groups. `registerGroups()` fills the chat slots, and <GroupsHost /> beside the chat screen runs live updates,
 * invites and the Create Group form.
 *
 * For the drawer and the title menu: openCreateGroup, useUnreadGroups, markGroupUnread, copyGroupInvite, useLeaveGroup.
 * For the Tools button in a group: shareCalculator(toolId, toolName) and sharedCalculators(messages).
 */
import { useObservable } from "./observable";
import { members, pendingJoin, sender } from "./runtime";

export { openCreateGroup } from "./create-group-state";
export { GroupsHost } from "./groups-host";
export { joinCodeFrom } from "./join-code";
export { registerGroups, sharedCalculators } from "./register";
export { markGroupSeen, markGroupUnread, useUnreadGroups } from "./unread";
export { useLeaveGroup } from "./use-leave-group";

// Whether an invite link is waiting for this person to sign in.
export const useInviteWaiting = () => useObservable(pendingJoin.code, (code) => code !== null);

export const copyGroupInvite = members.copyInvite;
export const keepJoinCode = pendingJoin.keep;
export const shareCalculator = sender.shareCalculator;
