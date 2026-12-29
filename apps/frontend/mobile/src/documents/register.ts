import { chatSlots } from "@/chat/slots";
import { AttachButton } from "./attach-button";
import { Attachment } from "./attachment";
import { CaseLink } from "./case-link";
import { DocumentMessage } from "./document-message";
import { documentChat } from "./runtime";
import { temporaryFiles } from "./temporary-files";

// Call once, where the app starts. Render <DocumentsHost /> beside the chat screen as well.
export function registerDocuments(): void {
  // Left behind if the app was closed while a document was attached or being sent.
  temporaryFiles.clear();
  Object.assign(chatSlots, { AttachButton, Attachment, CaseLink, DocumentMessage });
  chatSlots.senders = [...(chatSlots.senders ?? []), { accepts: documentChat.accepts, send: (text) => void documentChat.send(text) }];
}
