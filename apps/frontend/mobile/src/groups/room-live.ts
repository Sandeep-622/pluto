import { fetchConversationMessages, isRoomRevoked, toLocalMessage } from "@pluto/shared/chats-api";
import type { RoomRealtimeEvent } from "@pluto/shared/contract";
import type { Message } from "@pluto/shared/history";
import { connectRoomRealtime, negotiateRoomRealtime } from "@pluto/shared/realtime";
import type { ConversationStore } from "../conversations/store";
import type { Account } from "./account";
import { addMessage, applyEndings, applyRoomEvent, mergePage, restoreNewer, type BotDone } from "./room-messages";

const historyLimit = 100;
const retryDelaysMs = [2000, 5000, 15000];
// A connection that lasted this long was a good one, so the retries start over when it drops.
const steadyMs = 60_000;
const accessEnded = "You no longer have access to this study group.";

type LiveOptions = {
  store: ConversationStore;
  account: Account;
  onMembersChanged: (roomId: string) => void;
};

type Connection = {
  roomId: string;
  controller: AbortController;
  // Messages heard of since connecting, with the moment of the latest news.
  live: Map<string, number>;
  // Messages and cases deleted since connecting. A list requested earlier can still contain them.
  deleted: Set<string>;
  // Ends of answers that this phone has not received yet.
  endings: Map<string, BotDone>;
  disconnect?: () => void;
  unsubscribe?: () => void;
};

export type RoomLive = ReturnType<typeof createRoomLive>;

/*
 * Keeps the open study group up to date with one socket, and loads the whole list each time it connects, because nothing
 * is delivered while the phone is away. Call `open` when the group opens or the app returns, and `close` when either ends.
 */
export function createRoomLive({ store, account, onMembersChanged }: LiveOptions) {
  let connection: Connection | null = null;
  let moment = 0;
  let streamingId: string | null = null;
  // Messages the server has given in full. They never go back to loading.
  const settled = new Set<string>();

  const messagesOf = (roomId: string) => store.getState().conversations.find((item) => item.id === roomId)?.messages;
  const isGone = ({ deleted }: Connection, message: Message) =>
    deleted.has(message.id) || (message.caseReference !== undefined && deleted.has(message.caseReference.id));

  function open(roomId: string): void {
    close();
    const current: Connection = { roomId, controller: new AbortController(), live: new Map(), deleted: new Set(), endings: new Map() };
    connection = current;
    current.unsubscribe = protect(current);
    void connect(current, 0);
  }

  function close(): void {
    connection?.controller.abort();
    connection?.disconnect?.();
    connection?.unsubscribe?.();
    connection = null;
  }

  // Watches for older lists that the chat store puts over newer messages, and for answers whose end is already here.
  function protect(current: Connection): () => void {
    const { roomId, live, endings } = current;
    let seen = messagesOf(roomId);
    return store.subscribe(() => {
      const messages = messagesOf(roomId);
      if (!messages || messages === seen) return;
      const present = messages.some((message) => isGone(current, message)) ? messages.filter((message) => !isGone(current, message)) : messages;
      const newer = seen ? restoreNewer(seen.filter((message) => !isGone(current, message)), present, new Set(live.keys()), settled) : present;
      const restored = applyEndings(newer, endings, streamingId);
      seen = restored;
      if (restored !== messages) store.updateMessages(roomId, () => restored);
    });
  }

  async function connect(current: Connection, attempt: number): Promise<void> {
    const { roomId, controller: { signal } } = current;
    const accessToken = account.token();
    if (signal.aborted || !accessToken) return;
    const retry = (tried: number) => {
      if (tried < retryDelaysMs.length) setTimeout(() => void connect(current, tried + 1), retryDelaysMs[tried]);
    };
    const negotiated = await negotiateRoomRealtime(accessToken, roomId, signal);
    if (signal.aborted) return;
    if (!negotiated.enabled) {
      // The list is loaded either way. Only a server that says it has no live updates is not asked again.
      const loaded = await refetch();
      if (negotiated.failed || !loaded) retry(attempt);
      return;
    }
    let connectedAt = 0;
    current.disconnect = connectRoomRealtime({
      url: negotiated.url,
      group: negotiated.group,
      onEvent: (event) => receive(current, event),
      onConnected: () => {
        connectedAt = Date.now();
        void refetch();
      },
      onDisconnected: () => {
        if (!connectedAt) void refetch();
        retry(connectedAt && Date.now() - connectedAt > steadyMs ? 0 : attempt);
      }
    });
  }

  // Resolves to whether the list was loaded.
  async function refetch(): Promise<boolean> {
    const current = connection;
    const accessToken = account.token();
    if (!current || !accessToken) return false;
    const { roomId, controller: { signal }, live, deleted } = current;
    const startedAt = moment;
    const page = await fetchConversationMessages(accessToken, roomId, { limit: historyLimit }, signal);
    if (signal.aborted) return false;
    if (!page) {
      await checkAccess(roomId);
      return false;
    }
    page.deletedCaseIds?.forEach((id) => deleted.add(id));
    const listed = page.messages.map(toLocalMessage).filter((message) => !isGone(current, message));
    for (const message of listed) if (message.status !== "loading") settled.add(message.id);
    const present = new Set(listed.map((message) => message.id));
    for (const [id, at] of live) if (at <= startedAt && !present.has(id)) live.delete(id);
    const recent = new Set([...live].flatMap(([id, at]) => (at > startedAt ? [id] : [])));
    store.updateMessages(roomId, (messages) => mergePage(messages, listed, recent, streamingId));
    store.forgetDeletedCases(page.deletedCaseIds ?? []);
    return true;
  }

  // A request fails because of the connection or because this person was removed. Only the list of groups can tell which.
  async function checkAccess(roomId: string): Promise<void> {
    const accessToken = account.token();
    const here = account.stay();
    if (!accessToken || !await isRoomRevoked(accessToken, roomId, connection?.controller.signal)) return;
    if (!here() || !messagesOf(roomId)) return;
    store.dropConversation(roomId);
    store.setError(accessEnded);
  }

  function receive(current: Connection, event: RoomRealtimeEvent): void {
    const { roomId, live, deleted, endings } = current;
    if (current !== connection || event.roomId !== roomId) return;
    if (event.type === "members.changed") return onMembersChanged(roomId);
    if (event.type === "message.deleted") return remove(roomId, event.messageId);
    if (event.type === "case.deleted") {
      deleted.add(event.caseId);
      return store.forgetDeletedCases([event.caseId]);
    }
    const created = event.type === "message.created" ? event.message : undefined;
    if (created && isGone(current, toLocalMessage(created))) return;
    if (event.type === "bot.done" && !messagesOf(roomId)?.some((message) => message.id === event.messageId)) {
      endings.set(event.messageId, event);
      return;
    }
    live.set("message" in event ? event.message.id : event.messageId, ++moment);
    store.updateConversation(roomId, (item) => ({
      ...item, updatedAt: Math.max(item.updatedAt, created?.createdAt ?? 0), messages: applyRoomEvent(item.messages, event, streamingId)
    }));
  }

  // A message the server returned to this phone. It counts as live, so a list requested earlier cannot remove it.
  function add(roomId: string, message: Message): void {
    if (connection?.roomId === roomId) connection.live.set(message.id, ++moment);
    store.updateMessages(roomId, (messages) => addMessage(messages, message, streamingId));
  }

  function remove(roomId: string, messageId: string): void {
    if (connection?.roomId === roomId) {
      connection.live.delete(messageId);
      connection.deleted.add(messageId);
    }
    store.updateMessages(roomId, (messages) => messages.filter((message) => message.id !== messageId));
  }

  return {
    open, close, refetch, checkAccess, add, remove,
    // The answer this phone is reading as a stream.
    startStreaming(messageId: string): void {
      streamingId = messageId;
    },
    endStreaming(messageId: string): void {
      if (streamingId === messageId) streamingId = null;
    }
  };
}
