import { ChatScreen } from "@/chat/chat-screen";
import { DocumentsHost, registerDocuments } from "@/documents";
import { GroupsHost, registerGroups } from "@/groups";

registerDocuments();
registerGroups();

export default function HomeScreen() {
  return (
    <>
      <ChatScreen />
      <DocumentsHost />
      <GroupsHost />
    </>
  );
}
