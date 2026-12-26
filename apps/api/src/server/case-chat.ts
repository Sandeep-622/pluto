import type { ChatStore } from "./chat-store";
import type { RealtimeService } from "./realtime";
import type { CaseActor, CaseStore } from "./case-store";
import { requireCase } from "./case-domain";

export function documentConversationPreparer(chats: ChatStore) {
  return async (actor: CaseActor, conversationId: string) => {
    requireCase(chats.isAvailable(), 503, "document-chat-storage", "Private conversation storage is unavailable.");
    const conversation = await chats.ensureDirectConversation({ userId: actor.id }, conversationId, "Document conversation");
    requireCase(conversation.type === "direct", 403, "document-private", "Document upload is available in private chats only.");
  };
}
export function caseReferenceWriter(chats: ChatStore, realtime: RealtimeService) {
  return async (store: CaseStore, id: string, actor: CaseActor, conversationId: string, requestId: string) => {
    const { record } = await store.owner(id, actor);
    requireCase(chats.isAvailable(), 503, "case-reference-storage", "Conversation storage is unavailable; no case link was confirmed.");
    const room = await chats.assertMember(actor.id, conversationId);
    requireCase(room, 403, "case-reference-room", "An existing authorized cloud conversation is required.");
    requireCase(!record.documentChat || room.type === "direct", 403, "document-private", "Automatic document chats cannot be published to a group.");
    requireCase(chats.deleteCaseReferences, 503, "case-reference-cleanup", "Case-card deletion must be configured before publishing a link.");
    if (room.type === "group") await store.access(id, actor, { groupId: conversationId });
    await store.mutate(id, (record) => {
      record.cardConversationIds ??= [];
      if (!record.cardConversationIds.includes(conversationId)) record.cardConversationIds.push(conversationId);
    });
    const message = await chats.appendMessage({ userId: actor.id }, conversationId, {
      id: requestId, role: "user", senderType: "system", senderId: actor.id,
      senderName: "Case analysis", text: "Case analysis link. Access requires current permission; the case may later be unavailable.",
      includeWeb: record.documentChat?.includeWeb ?? false, sections: [], status: "complete",
      caseReference: { id, ...(record.documentChat ? { extractedTextOnly: true as const } : {}), ...(room.type === "group" ? { groupId: conversationId } : {}) }
    });
    const saved = await chats.listMessages(actor.id, conversationId, { before: `${message.seq}~`, limit: 1 });
    requireCase(saved?.messages.some((item) => item.id === requestId && item.caseReference?.id === id),
      503, "case-reference-persistence", "The neutral case link was not confirmed in conversation storage. Refresh before retrying.");
    requireCase(await chats.assertMember(actor.id, conversationId), 403, "case-reference-room", "Conversation access was withdrawn.");
    await store.owner(id, actor);
    if (room.type === "group") {
      await store.access(id, actor, { groupId: conversationId });
      await realtime.publishRoomEvent(conversationId, { type: "message.created", roomId: conversationId, message });
    }
  };
}

export function caseReferenceRemover(chats: ChatStore, realtime: RealtimeService) {
  return async (caseId: string, conversationId: string) => {
    requireCase(chats.isAvailable() && chats.deleteCaseReferences, 503, "case-reference-cleanup", "Conversation case-card deletion is unavailable; deletion remains pending.");
    await chats.deleteCaseReferences(conversationId, caseId);
    await realtime.publishRoomEvent(conversationId, { type: "case.deleted", roomId: conversationId, caseId });
  };
}
