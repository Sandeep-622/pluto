import { apiFetch, apiUrl } from "@pluto/shared/api";
import { deleteRoomCalc, sendRoomMessage, toLocalMessage } from "@pluto/shared/chats-api";
import { maxMentionsPerMessage } from "@pluto/shared/contract";
import type { Message } from "@pluto/shared/history";
import { mentionedUserIds } from "@pluto/shared/mentions";
import { activeConversation, fullChatLength, maxQuestionLength } from "../conversations/state";
import type { ConversationStore } from "../conversations/store";
import type { Account } from "./account";
import type { RoomLive } from "./room-live";

type Picked = { userId: string; label: string };
type SenderOptions = {
  store: ConversationStore;
  live: RoomLive;
  account: Account;
  newId: () => string;
  sessionId: () => string;
};

const text = {
  full: "This chat has reached the demo limit. Start a new chat to continue.",
  signIn: "Sign in with Google to ask a question."
};

export function createRoomSender({ store, live, account, newId, sessionId }: SenderOptions) {
  // Members picked from the list, per group. Only those whose @name is still in the message are sent as mentions.
  const picked = new Map<string, Picked[]>();
  // A message with an unknown outcome. Sending the same text again reuses its ID, which the server stores only once.
  let unconfirmed: { roomId: string; id: string; text: string } | null = null;

  function pickMention(member: Picked): void {
    const roomId = store.getState().activeId;
    if (roomId) picked.set(roomId, [...(picked.get(roomId) ?? []), member]);
  }

  async function send(input: string): Promise<void> {
    const state = store.getState();
    const room = activeConversation(state);
    const message = input.trim();
    if (room?.type !== "group" || !message || message.length > maxQuestionLength || state.busy) return;
    const user = account.person();
    const here = account.stay();
    if (!user) return store.setError(text.signIn);
    if (room.messages.length >= fullChatLength) return store.setError(text.full);

    const roomId = room.id;
    const includeWeb = state.includeWeb && state.webAvailable;
    const mentions = mentionedUserIds(message, picked.get(roomId) ?? []).slice(0, maxMentionsPerMessage);
    const repeated = unconfirmed?.roomId === roomId && unconfirmed.text === message;
    const own: Message = {
      id: repeated && unconfirmed ? unconfirmed.id : newId(),
      role: "user", senderId: state.viewerId ?? undefined, senderName: user.name || "You", text: message, includeWeb, sections: [], status: "complete",
      mentions: mentions.length ? mentions : undefined
    };
    unconfirmed = null;
    const endWork = store.beginWork(own.id, () => undefined);
    store.updateConversation(roomId, (item) => ({ ...item, updatedAt: Date.now(), messages: [...item.messages.filter(({ id }) => id !== own.id), own] }));
    store.setDraft("");
    store.setError("");
    store.showEnd();
    const sent = await sendRoomMessage(user.token, roomId, { text: message, includeWeb, clientMessageId: own.id, mentions: own.mentions });
    if (!here()) {
      endWork();
      // After an expired sign-in the text waits for the same person. After sign-out there is nothing left to return.
      if ("error" in sent) returnToDraft(roomId, own);
      return;
    }
    if ("error" in sent) {
      endWork();
      if (sent.status === 0) unconfirmed = { roomId, id: own.id, text: message };
      return returnToDraft(roomId, own, sent.error);
    }
    picked.delete(roomId);
    live.add(roomId, toLocalMessage(sent.message));
    // `ask` marks the app busy itself before the message's own mark ends, so the composer never opens in between.
    const answered = sent.shouldInvokeBot ? ask(roomId, message, includeWeb, user.token) : undefined;
    endWork();
    await answered;
  }

  // An unsent message goes back to the composer, unless a live event shows that it did arrive.
  function returnToDraft(roomId: string, own: Message, error = ""): void {
    const current = activeConversation(store.getState());
    if (current?.id !== roomId) return;
    if (current.messages.some((message) => message.id === own.id && !message.seq)) {
      store.updateMessages(roomId, (messages) => messages.filter((message) => message.id !== own.id));
      store.setDraft(own.text);
    }
    if (error) store.setError(error);
  }

  async function ask(roomId: string, question: string, includeWeb: boolean, token: string): Promise<void> {
    const answer: Message = { id: newId(), role: "assistant", senderName: "Medeula", text: "", includeWeb, sections: [], status: "loading" };
    const here = account.stay();
    live.startStreaming(answer.id);
    store.updateConversation(roomId, (item) => ({ ...item, updatedAt: Date.now(), messages: [...item.messages, answer] }));
    const outcome = await store.streamAnswer({
      conversationId: roomId,
      messageId: answer.id,
      request: (signal) => apiFetch(apiUrl("rooms", `${encodeURIComponent(roomId)}/ask`), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question, includeWeb, answerFormat: "combined", messageId: answer.id, sessionId: sessionId() }),
        signal
      })
    });
    live.endStreaming(answer.id);
    // The server may have finished an answer that this phone lost.
    if (outcome === "failed" && here()) void live.refetch();
  }

  // Opens a calculator for the whole group.
  async function shareCalculator(toolId: string, toolName: string): Promise<void> {
    const state = store.getState();
    const room = activeConversation(state);
    const user = account.person();
    const here = account.stay();
    if (room?.type !== "group" || !user) return;
    // "Only books" follows the last message of the chat, so a calculator carries the current choice on.
    const sent = await sendRoomMessage(user.token, room.id, { text: toolName, includeWeb: state.includeWeb, clientMessageId: newId(), calc: { toolId } });
    if (!here()) return;
    if ("error" in sent) return store.setError(sent.error);
    live.add(room.id, toLocalMessage(sent.message));
    store.reveal(sent.message.id);
  }

  // Resolves to whether it was deleted.
  async function deleteCalculator(roomId: string, message: Message): Promise<boolean> {
    const user = account.person();
    const here = account.stay();
    if (!user || !message.seq) return false;
    const result = await deleteRoomCalc(user.token, roomId, message.id, message.seq);
    if (!here()) return false;
    if ("error" in result) {
      store.setError(result.error);
      return false;
    }
    live.remove(roomId, message.id);
    return true;
  }

  function reset(): void {
    picked.clear();
    unconfirmed = null;
  }

  return { send, pickMention, shareCalculator, deleteCalculator, reset };
}
