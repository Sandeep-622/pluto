import { useEffect, useLayoutEffect } from "react";
import { AppState } from "react-native";
import { activeConversation, useConversations } from "@/conversations";
import { useSession } from "@/session/session-context";
import { CreateGroupForm } from "./create-group-form";
import { useObservable } from "./observable";
import { closeRoom, joinPendingGroup, members, openRoom, pendingJoin, setAccount } from "./runtime";
import { markGroupSeen } from "./unread";

// Runs study groups beside the chat screen: live updates for the open group, waiting invites and the Create Group form.
export function GroupsHost() {
  const { token, user } = useSession();
  const { email, name } = user ?? {};
  useLayoutEffect(() => {
    setAccount(token && email ? { email, token, name } : null);
  }, [email, token, name]);
  // This screen goes away on sign-out before it could see that the token is gone.
  useLayoutEffect(() => () => setAccount(null), []);

  useLiveRoom(token !== null);
  useSeenRoom();
  usePendingJoin(token !== null);
  return <CreateGroupForm />;
}

function useLiveRoom(signedIn: boolean): void {
  const roomId = useConversations((state) => (state.cloudAvailable && activeConversation(state)?.type === "group" ? state.activeId : null));
  useEffect(() => {
    if (!signedIn || !roomId) return;
    let away = AppState.currentState === "background";
    if (!away) openRoom(roomId);
    // Phones cut connections in the background, so it is closed there and everything is loaded again on return.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background" && !away) {
        away = true;
        closeRoom();
      } else if (state === "active" && away) {
        away = false;
        openRoom(roomId);
      }
    });
    return () => {
      subscription.remove();
      closeRoom();
      members.setPanelOpen(false);
    };
  }, [signedIn, roomId]);
}

function useSeenRoom(): void {
  const room = useConversations((state) => {
    const conversation = activeConversation(state);
    return conversation?.type === "group" ? conversation : undefined;
  });
  const id = room?.id;
  const updatedAt = room?.updatedAt ?? 0;
  const count = room?.messages.length;
  useEffect(() => {
    if (id) markGroupSeen(id, Math.max(updatedAt, Date.now()));
  }, [id, updatedAt, count]);
}

// The code stays until this person is signed in, past the profile questions, and their chats have loaded.
function usePendingJoin(signedIn: boolean): void {
  const code = useObservable(pendingJoin.code, (value) => value);
  const possible = useConversations((state) => state.cloudAvailable && !state.busy);
  useEffect(() => {
    if (signedIn && possible && code) void joinPendingGroup();
  }, [signedIn, possible, code]);
}
