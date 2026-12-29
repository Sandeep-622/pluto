import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { joinRoomByCode } from "@pluto/shared/chats-api";
import type { ConversationSummary } from "@pluto/shared/contract";
import { config } from "@/config";
import { conversationStore } from "@/conversations";
import { appSessionId } from "@/session/app-session-id";
import { deviceStore, onUserStoreCleared } from "@/storage/local-store";
import { createCalcSaves } from "./calc-saves";
import { createPendingJoin } from "./join-code";
import { useObservable } from "./observable";
import { createRoomLive } from "./room-live";
import { createRoster, type Roster } from "./room-roster";
import { createRoomSender } from "./room-send";

type Account = { token: string; name?: string };
let account: Account | null = null;
const token = () => account?.token ?? null;

export function setAccount(next: Account | null): void {
  account = next;
}

export const live = createRoomLive({ store: conversationStore, token, onMembersChanged: (roomId) => void members.load(roomId) });

export const members = createRoster({
  store: conversationStore,
  token,
  webOrigin: config.webOrigin,
  copy: Clipboard.setStringAsync,
  checkAccess: live.checkAccess
});

export const calcSaves = createCalcSaves({
  token,
  onSaved: live.add,
  onError: (roomId, error) => {
    if (conversationStore.getState().activeId === roomId) conversationStore.setError(error);
  }
});

export const sender = createRoomSender({ store: conversationStore, live, account: () => account, newId: randomUUID, sessionId: appSessionId });

export const pendingJoin = createPendingJoin(deviceStore);

onUserStoreCleared(() => {
  live.close();
  calcSaves.reset();
  members.reset();
  sender.reset();
});

export const useRoster = <T>(select: (roster: Roster) => T): T => useObservable(members.roster, select);

export function openRoom(roomId: string): void {
  live.open(roomId);
  members.open(roomId);
  calcSaves.flush();
}

export function closeRoom(): void {
  calcSaves.flush();
  live.close();
}

function showGroup({ id, title, updatedAt, role, memberCount }: ConversationSummary, isNew: boolean): void {
  conversationStore.upsertConversation({ id, title, updatedAt, type: "group", role, memberCount, messages: [] }, isNew);
  conversationStore.openConversation(id);
  // A list requested before the group existed must not remove it again. A new request replaces that one.
  conversationStore.refresh();
}

// Resolves to whether the group was created.
export async function createGroup(create: (accessToken: string) => Promise<ConversationSummary | null>): Promise<boolean> {
  const accessToken = token();
  const created = accessToken ? await create(accessToken) : null;
  if (created) showGroup(created, true);
  return created !== null;
}

export async function joinPendingGroup(code: string): Promise<void> {
  const accessToken = token();
  if (!accessToken) return;
  const result = await joinRoomByCode(accessToken, code);
  // Another link was opened, or the person signed out, while this was running.
  if (pendingJoin.code.get() !== code || !token()) return;
  pendingJoin.clear();
  if ("error" in result) conversationStore.setError(result.error);
  else showGroup(result.conversation, false);
}
