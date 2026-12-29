import { useEffect } from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import { trackingIdSchema } from "@pluto/shared/contract";
import { conversationStore } from "@/conversations";

// Opens a chat from a link, with the web's address: /chat/<id>.
export default function OpenChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useEffect(() => {
    if (trackingIdSchema.safeParse(id).success) conversationStore.openConversation(id);
  }, [id]);
  return <Redirect href="/" />;
}
