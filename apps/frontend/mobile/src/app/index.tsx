import { ChatScreen } from "@/chat/chat-screen";
import { GroupsHost, registerGroups } from "@/groups";

registerGroups();

export default function HomeScreen() {
  return (
    <>
      <ChatScreen />
      <GroupsHost />
    </>
  );
}
