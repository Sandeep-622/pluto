import { createRoomInvite, fetchRoomBlocks, fetchRoomMembers, leaveRoom, removeRoomMember, unblockRoomMember } from "@pluto/shared/chats-api";
import type { RoomBlock, RoomMember } from "@pluto/shared/contract";
import type { ConversationStore } from "../conversations/store";
import type { Account } from "./account";
import { createObservable } from "./observable";

const copiedForMs = 2500;

export type Roster = {
  roomId: string | null;
  // Empty until the first list arrives.
  members: RoomMember[];
  // People the owner removed. Only the owner can see them.
  blocks: RoomBlock[];
  panelOpen: boolean;
  // The member or block whose action is running. Other actions wait for it.
  busyUserId: string | null;
  notice: string;
  error: string;
  // The group whose invite link was just copied.
  copiedId: string | null;
};

type RosterOptions = {
  store: ConversationStore;
  account: Account;
  // The public address of the web app, or undefined when the build has none.
  webOrigin: string | undefined;
  copy: (text: string) => Promise<unknown>;
  checkAccess: (roomId: string) => Promise<void>;
};

const empty: Roster = { roomId: null, members: [], blocks: [], panelOpen: false, busyUserId: null, notice: "", error: "", copiedId: null };

// Owners can remove everyone except themselves.
export const canRemoveMember = (viewerIsOwner: boolean, member: RoomMember) => viewerIsOwner && member.role !== "owner";

export const inviteLink = (webOrigin: string, code: string) => `${webOrigin}/join?code=${encodeURIComponent(code)}`;

// Who is in the open study group, and what the members panel does.
export function createRoster({ store, account, webOrigin, copy, checkAccess }: RosterOptions) {
  const roster = createObservable<Roster>(empty);
  // Member lists can arrive out of order, so each request is numbered and only newer ones than the last shown count.
  let requests = 0;
  const shownRequest = new Map<string, number>();
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  const patch = (next: Partial<Roster>) => roster.set({ ...roster.get(), ...next });
  // Answers for a group that is no longer open are ignored.
  const patchRoom = (roomId: string, next: Partial<Roster>) => {
    if (roster.get().roomId === roomId) patch(next);
  };
  const isOwner = (roomId: string) => store.getState().conversations.find((item) => item.id === roomId)?.role === "owner";

  function setMembers(roomId: string, members: RoomMember[]): void {
    patchRoom(roomId, { members });
    store.updateConversation(roomId, (item) => (item.memberCount === members.length ? item : { ...item, memberCount: members.length }));
  }

  async function load(roomId: string): Promise<void> {
    const accessToken = account.token();
    const here = account.stay();
    if (!accessToken) return;
    const request = ++requests;
    const members = await fetchRoomMembers(accessToken, roomId);
    if (!here() || request < (shownRequest.get(roomId) ?? 0)) return;
    if (!members) return checkAccess(roomId);
    // This person is always on the list, so an empty one is broken. The last good list stays.
    if (!members.length) return;
    shownRequest.set(roomId, request);
    setMembers(roomId, members);
  }

  async function loadBlocks(roomId: string): Promise<void> {
    const accessToken = account.token();
    const here = account.stay();
    if (!accessToken || !isOwner(roomId)) return;
    const blocks = await fetchRoomBlocks(accessToken, roomId);
    if (blocks && here()) patchRoom(roomId, { blocks });
  }

  function open(roomId: string): void {
    if (roster.get().roomId !== roomId) patch({ ...empty, roomId, copiedId: roster.get().copiedId });
    void load(roomId);
    if (roster.get().panelOpen) void loadBlocks(roomId);
  }

  function setPanelOpen(panelOpen: boolean): void {
    const { roomId } = roster.get();
    if (!roomId) return;
    patch({ panelOpen, notice: "", error: "" });
    if (!panelOpen) return;
    void load(roomId);
    void loadBlocks(roomId);
  }

  async function removeMember(member: RoomMember): Promise<void> {
    const { roomId, busyUserId } = roster.get();
    const accessToken = account.token();
    const here = account.stay();
    if (!roomId || !accessToken || busyUserId || !canRemoveMember(isOwner(roomId), member)) return;
    patch({ busyUserId: member.userId, notice: "", error: "" });
    const result = await removeRoomMember(accessToken, roomId, member.userId);
    if (!here()) return;
    patchRoom(roomId, { busyUserId: null });
    if (!result.ok) {
      patchRoom(roomId, { error: result.error });
      // The list may be old, for example because the person already left.
      return load(roomId);
    }
    if (roster.get().roomId !== roomId) return;
    const { members, blocks } = roster.get();
    const { userId, displayName } = member;
    // A list requested before the removal still contains this person.
    shownRequest.set(roomId, ++requests);
    setMembers(roomId, members.filter((item) => item.userId !== userId));
    patch({ blocks: [{ userId, displayName, blockedAt: Date.now() }, ...blocks.filter((item) => item.userId !== userId)], notice: `Removed ${displayName}.` });
    await loadBlocks(roomId);
  }

  async function unblock({ userId, displayName }: RoomBlock): Promise<void> {
    const { roomId, busyUserId } = roster.get();
    const accessToken = account.token();
    const here = account.stay();
    if (!roomId || !accessToken || busyUserId || !isOwner(roomId)) return;
    patch({ busyUserId: userId, notice: "", error: "" });
    const result = await unblockRoomMember(accessToken, roomId, userId);
    if (!here()) return;
    patchRoom(roomId, { busyUserId: null });
    if (!result.ok) return patchRoom(roomId, { error: result.error });
    patchRoom(roomId, { blocks: roster.get().blocks.filter((item) => item.userId !== userId), notice: `${displayName} can join with an invite link again.` });
  }

  // Resolves to whether the link is on the clipboard.
  async function copyInvite(roomId: string): Promise<boolean> {
    const accessToken = account.token();
    const here = account.stay();
    if (!accessToken) return false;
    if (!webOrigin) {
      store.setError("Invite links are not set up in this version of the app.");
      return false;
    }
    const invite = await createRoomInvite(accessToken, roomId);
    if (!here()) return false;
    if (!invite) {
      store.setError("Could not generate an invite link.");
      return false;
    }
    try {
      await copy(inviteLink(webOrigin, invite.code));
    } catch {
      if (here()) store.setError("Could not copy the invite link. Please retry.");
      return false;
    }
    if (!here()) return false;
    clearTimeout(copiedTimer);
    patch({ copiedId: roomId });
    copiedTimer = setTimeout(() => patch({ copiedId: null }), copiedForMs);
    return true;
  }

  // Ask the person first.
  async function leave(roomId: string): Promise<void> {
    const accessToken = account.token();
    const here = account.stay();
    if (!accessToken) return;
    const left = await leaveRoom(accessToken, roomId);
    if (!here()) return;
    if (left) store.dropConversation(roomId);
    else store.setError("Could not leave this group.");
  }

  function reset(): void {
    clearTimeout(copiedTimer);
    shownRequest.clear();
    roster.set(empty);
  }

  return { roster, open, load, setPanelOpen, removeMember, unblock, copyInvite, leave, reset };
}
