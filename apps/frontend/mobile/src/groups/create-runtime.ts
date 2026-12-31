import { createGroupRoom } from "@pluto/shared/chats-api";
import type { ConversationSummary } from "@pluto/shared/contract";
import type { ConversationStore } from "../conversations/store";
import { createAccount, type Person } from "./account";
import { createCalcSaves } from "./calc-saves";
import { closeCreateGroup } from "./create-group-state";
import { createPendingJoin, type KeyValueStore } from "./join-code";
import { requestJoin } from "./join-request";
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

// "waiting" means the server could not answer, so the invite is kept for another try.
export type JoinOutcome = "done" | "waiting";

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

  let joining: { code: string; here: () => boolean; outcome: Promise<JoinOutcome> } | null = null;

  // The invite whose delay this person has been told about.
  let announced: string | null = null;

  async function join(person: Person, code: string, here: () => boolean): Promise<JoinOutcome> {
    const result = await requestJoin(person.token, code);
    // Another link was opened while this was running.
    if (!here() || pendingJoin.code.get() !== code) return "done";
    if (result.type === "unreachable") {
      if (announced !== code) store.setError("Could not reach the server to join this group. Your invite is kept, and the app will try again.");
      announced = code;
      return "waiting";
    }
    announced = null;
    pendingJoin.clear();
    if (result.type === "refused") store.setError(result.error);
    else showGroup(result.conversation, false);
    return "done";
  }

  // Calls made while the same invite is being joined share one request.
  function joinPendingGroup(): Promise<JoinOutcome> {
    const person = account.person();
    const code = person && pendingJoin.codeFor(person.email);
    if (!code) return Promise.resolve("done");
    if (joining?.code === code && joining.here()) return joining.outcome;
    const here = account.stay();
    const run = { code, here, outcome: join(person, code, here) };
    joining = run;
    void run.outcome.finally(() => {
      if (joining === run) joining = null;
    });
    return run.outcome;
  }

  return { setAccount, stay: account.stay, live, members, calcSaves, sender, pendingJoin, openRoom, closeRoom, createGroup, joinPendingGroup };
}
