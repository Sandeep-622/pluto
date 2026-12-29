import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { config } from "@/config";
import { conversationStore } from "@/conversations";
import { appSessionId } from "@/session/app-session-id";
import { deviceStore, onUserStoreCleared } from "@/storage/local-store";
import { createGroupsRuntime } from "./create-runtime";
import { useObservable } from "./observable";
import type { Roster } from "./room-roster";

export const { setAccount, stay, live, members, calcSaves, sender, pendingJoin, openRoom, closeRoom, createGroup, joinPendingGroup } = createGroupsRuntime({
  store: conversationStore,
  deviceStorage: deviceStore,
  onUserStoreCleared,
  webOrigin: config.webOrigin,
  copy: Clipboard.setStringAsync,
  newId: randomUUID,
  sessionId: appSessionId
});

export const useRoster = <T>(select: (roster: Roster) => T): T => useObservable(members.roster, select);
