import { ChatScreen } from "@/chat/chat-screen";
import { DocumentsHost, registerDocuments } from "@/documents";

registerDocuments();

export default function HomeScreen() {
  return (
    <>
      <ChatScreen />
      <DocumentsHost />
    </>
  );
}
