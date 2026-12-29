import { Stack } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet } from "react-native";
import { ChatIntro } from "@/chat/chat-intro";
import { Composer } from "@/chat/composer";
import { MessageList } from "@/chat/message-list";
import { useChat } from "@/chat/use-chat";
import { useMessageFeedback } from "@/chat/use-feedback";
import { spacing } from "@/theme";
import { AppText, Screen } from "@/ui";

export default function ChatHome() {
  const chat = useChat();
  const sendFeedback = useMessageFeedback({ conversationId: chat.conversationId, updateMessage: chat.updateMessage });
  return (
    <Screen style={styles.flush}>
      <Stack.Screen options={{ headerRight: () => <NewChatButton onPress={chat.startNewChat} /> }} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <MessageList messages={chat.messages} onFeedback={sendFeedback} empty={<ChatIntro />} />
        <Composer
          busy={chat.busy}
          includeWeb={chat.includeWeb}
          onIncludeWebChange={chat.setIncludeWeb}
          onSend={chat.send}
          onStop={chat.stop}
        />
      </KeyboardAvoidingView>
    </Screen>
  );
}

function NewChatButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Start a new chat" onPress={onPress} style={styles.newChat}>
      <AppText variant="label">New chat</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flush: { padding: 0 },
  flex: { flex: 1 },
  newChat: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: spacing.sm }
});
