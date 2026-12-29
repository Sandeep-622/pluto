import { randomUUID } from "expo-crypto";
import { useSyncExternalStore } from "react";
import { chatSlots } from "@/chat/slots";
import { conversationStore } from "@/conversations";
import { onUserStoreCleared } from "@/storage/local-store";
import { createDocumentChat, type DocumentState } from "./document-chat";
import { pickDocument } from "./picker";
import { temporaryFiles } from "./temporary-files";
import { uploadDocument } from "./upload";

export const documentChat = createDocumentChat({
  store: conversationStore,
  newId: randomUUID,
  pick: pickDocument,
  upload: uploadDocument,
  files: temporaryFiles,
  onStarted: (id) => chatSlots.calculators?.keepNewChatItems(id)
});
onUserStoreCleared(documentChat.reset);

// `select` must return something kept in the state, not a new object, or the component renders forever.
export function useDocuments<T>(select: (state: DocumentState) => T): T {
  return useSyncExternalStore(documentChat.subscribe, () => select(documentChat.getState()));
}
