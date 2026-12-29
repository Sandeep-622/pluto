import { createGroupRoom, joinRoomByCode } from "@pluto/shared/chats-api";
import type { ConversationSummary } from "@pluto/shared/contract";
import type { ConversationStore } from "../conversations/store";
import { createAccount, type Person } from "./account";
import { createCalcSaves } from "./calc-saves";
import { closeCreateGroup } from "./create-group-state";
import { createPendingJoin, type KeyValueStore } from "./join-code";
import { createRoomLive } from "./room-live";
import { createRoster } from "./room-roster";
import { createRoomSender } from "./room-send";

type RuntimeOptions = {
  store: ConversationStore;
  // Survives sign-out, unlike everything else here.
  deviceStorage: KeyValueStore;
  onUserStoreCleared: (listener: () => void) => void;
  webOrigin: string | undefined;
  copy: (text: string) => Promise<unknown>;
  newId: () => string;
  sessionId: () => string;
};

// Everything study groups do outside the screens. runtime.ts connects it to the phone.
export function createGroupsRuntime({ store, deviceStorage, onUserStoreCleared, webOrigin, copy, newId, sessionId }: RuntimeOptions) {
  const account = createAccount();
  const live = createRoomLive({ store, account, onMembersChanged: (roomId) => void members.load(roomId) });

  const members = createRoster({
    store,
    account,
    webOrigin,
    copy,
    checkAccess: live.checkAccess
  });

  const calcSaves = createCalcSaves({
    account,
    onSaved: live.add,
    onError: (roomId, error) => {
      if (store.getState().activeId === roomId) store.setError(error);
    }
  });

  const sender = createRoomSender({ store, live, account, newId, sessionId });

  const pendingJoin = createPendingJoin(deviceStorage, () => account.person()?.email ?? null);

  // Call at every sign-in, renewal and sign-out. Unsaved calculators and unsent messages stay for the same person, whose
  // sign-in may only have expired; `onUserStoreCleared` erases them.
  function setAccount(next: Person | null): void {
    account.set(next);
    if (next) return pendingJoin.claim(next.email);
    live.close();
    members.reset();
    closeCreateGroup();
  }

  onUserStoreCleared(() => {
    setAccount(null);
    pendingJoin.dropClaimed();
    calcSaves.reset();
    sender.reset();
  });

  function openRoom(roomId: string): void {
    live.open(roomId);
    members.open(roomId);
    calcSaves.flush();
  }

  function closeRoom(): void {
    calcSaves.flush();
    live.close();
  }

  function showGroup({ id, title, updatedAt, role, memberCount }: ConversationSummary, isNew: boolean): void {
    store.upsertConversation({ id, title, updatedAt, type: "group", role, memberCount, messages: [] }, isNew);
    store.openConversation(id);
    // A list requested before the group existed must not remove it again. A new request replaces that one.
    store.refresh();
  }

  // "ended" means the person signed out meanwhile, so there is nobody to tell.
  async function createGroup(title: string): Promise<"created" | "failed" | "ended"> {
    const accessToken = account.token();
    const here = account.stay();
    if (!accessToken) return "ended";
    const created = await createGroupRoom(accessToken, title);
    if (!here()) return "ended";
    if (!created) return "failed";
    showGroup(created, true);
    return "created";
  }

  async function joinPendingGroup(): Promise<void> {
    const person = account.person();
    const here = account.stay();
    const code = person && pendingJoin.codeFor(person.email);
    if (!code) return;
    const result = await joinRoomByCode(person.token, code);
    // Another link was opened while this was running.
    if (!here() || pendingJoin.code.get() !== code) return;
    pendingJoin.clear();
    if ("error" in result) store.setError(result.error);
    else showGroup(result.conversation, false);
  }

  return { setAccount, stay: account.stay, live, members, calcSaves, sender, pendingJoin, openRoom, closeRoom, createGroup, joinPendingGroup };
}
