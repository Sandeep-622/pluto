import { ChatScreen } from "@/chat/chat-screen";
import { DocumentsHost, registerDocuments } from "@/documents";
import { GroupsHost, registerGroups, shareCalculator, sharedCalculators } from "@/groups";
import { registerTools } from "@/tools/register";

registerDocuments();
registerGroups();
registerTools({ share: shareCalculator, shared: sharedCalculators });

export default function HomeScreen() {
  return (
    <>
      <ChatScreen />
      <DocumentsHost />
      <GroupsHost />
    </>
  );
}
