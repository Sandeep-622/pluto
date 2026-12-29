import { fetchConversationMessages, isRoomRevoked, toLocalMessage } from "@pluto/shared/chats-api";
import type { RoomRealtimeEvent } from "@pluto/shared/contract";
import type { Message } from "@pluto/shared/history";
import { connectRoomRealtime, negotiateRoomRealtime } from "@pluto/shared/realtime";
import type { ConversationStore } from "../conversations/store";
import { addMessage, applyRoomEvent, mergePage, restoreNewer } from "./room-messages";

const historyLimit = 100;
const retryDelaysMs = [2000, 5000, 15000];
// A connection that lasted this long was a good one, so the retries start over when it drops.
const steadyMs = 60_000;
const accessEnded = "You no longer have access to this study group.";

type LiveOptions = {
  store: ConversationStore;
  token: () => string | null;
  onMembersChanged: (roomId: string) => void;
};

type Connection = {
  roomId: string;
  controller: AbortController;
  // Messages heard of since connecting, with the moment of the latest news.
  live: Map<string, number>;
  // Messages and cases deleted since connecting. A list requested earlier can still contain them.
  deleted: Set<string>;
  disconnect?: () => void;
  unsubscribe?: () => void;
};

export type RoomLive = ReturnType<typeof createRoomLive>;

/*
 * Keeps the open study group up to date with one socket, and loads the whole list each time it connects, because nothing
 * is delivered while the phone is away. Call `open` when the group opens or the app returns, and `close` when either ends.
 */
export function createRoomLive({ store, token, onMembersChanged }: LiveOptions) {
  let connection: Connection | null = null;
  let moment = 0;
  let streamingId: string | null = null;

  const messagesOf = (roomId: string) => store.getState().conversations.find((item) => item.id === roomId)?.messages;
  const isGone = ({ deleted }: Connection, message: Message) =>
    deleted.has(message.id) || (message.caseReference !== undefined && deleted.has(message.caseReference.id));

  function open(roomId: string): void {
    close();
    const current: Connection = { roomId, controller: new AbortController(), live: new Map(), deleted: new Set() };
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

  // Watches for older lists that the chat store puts over newer messages.
  function protect(current: Connection): () => void {
    const { roomId, live } = current;
    let seen = messagesOf(roomId);
    return store.subscribe(() => {
      const messages = messagesOf(roomId);
      if (!messages || messages === seen) return;
      const present = messages.some((message) => isGone(current, message)) ? messages.filter((message) => !isGone(current, message)) : messages;
      seen = seen ? restoreNewer(seen.filter((message) => !isGone(current, message)), present, new Set(live.keys())) : present;
      const restored = seen;
      if (restored !== messages) store.updateMessages(roomId, () => restored);
    });
  }

  async function connect(current: Connection, attempt: number): Promise<void> {
    const { roomId, controller: { signal } } = current;
    const accessToken = token();
    if (signal.aborted || !accessToken) return;
    const retry = (tried: number) => {
      if (tried < retryDelaysMs.length) setTimeout(() => void connect(current, tried + 1), retryDelaysMs[tried]);
    };
    const negotiated = await negotiateRoomRealtime(accessToken, roomId, signal);
    if (signal.aborted) return;
    if (!negotiated.enabled) {
      // If the list loads, the network is fine and the server has no live updates to give.
      if (!await refetch()) retry(attempt);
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
    const accessToken = token();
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
    const present = new Set(listed.map((message) => message.id));
    for (const [id, at] of live) if (at <= startedAt && !present.has(id)) live.delete(id);
    const recent = new Set([...live].flatMap(([id, at]) => (at > startedAt ? [id] : [])));
    store.updateMessages(roomId, (messages) => mergePage(messages, listed, recent, streamingId));
    store.forgetDeletedCases(page.deletedCaseIds ?? []);
    return true;
  }

  // A request fails because of the connection or because this person was removed. Only the list of groups can tell which.
  async function checkAccess(roomId: string): Promise<void> {
    const accessToken = token();
    if (!accessToken || !await isRoomRevoked(accessToken, roomId, connection?.controller.signal)) return;
    if (!messagesOf(roomId)) return;
    store.dropConversation(roomId);
    store.setError(accessEnded);
  }

  function receive(current: Connection, event: RoomRealtimeEvent): void {
    const { roomId, live, deleted } = current;
    if (current !== connection || event.roomId !== roomId) return;
    if (event.type === "members.changed") return onMembersChanged(roomId);
    if (event.type === "message.deleted") return remove(roomId, event.messageId);
    if (event.type === "case.deleted") {
      deleted.add(event.caseId);
      return store.forgetDeletedCases([event.caseId]);
    }
    const created = event.type === "message.created" ? event.message : undefined;
    if (created && isGone(current, toLocalMessage(created))) return;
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
    // The answer this phone is reading as a stream, or null.
    setStreaming(messageId: string | null): void {
      streamingId = messageId;
    }
  };
}
