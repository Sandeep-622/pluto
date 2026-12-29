import { useLocalSearchParams } from "expo-router";
import { ActivityIndicator, StyleSheet } from "react-native";
import { trackingIdSchema } from "@pluto/shared/contract";
import { MessageList } from "@/chat/message-list";
import { useConversation } from "@/chat/use-conversation";
import { useMessageFeedback } from "@/chat/use-feedback";
import { spacing } from "@/theme";
import { AppText, Button, Screen } from "@/ui";

export default function ConversationScreen() {
  const { conversationId } = useLocalSearchParams<{ conversationId?: string }>();
  const parsed = trackingIdSchema.safeParse(conversationId);
  if (!parsed.success) {
    return (
      <Screen style={styles.stack}>
        <AppText tone="danger">This conversation link is not valid.</AppText>
      </Screen>
    );
  }
  return <ConversationView conversationId={parsed.data} />;
}

function ConversationView({ conversationId }: { conversationId: string }) {
  const conversation = useConversation(conversationId);
  const sendFeedback = useMessageFeedback({ conversationId, updateMessage: conversation.updateMessage });

  if (conversation.status === "loading") {
    return (
      <Screen style={styles.centered}>
        <ActivityIndicator accessibilityLabel="Loading conversation" />
      </Screen>
    );
  }

  if (conversation.status === "failed") {
    return (
      <Screen style={styles.stack}>
        <AppText tone="danger">{conversation.notice}</AppText>
        <Button title="Try again" accessibilityLabel="Try loading this conversation again" onPress={conversation.retry} />
      </Screen>
    );
  }

  return (
    <Screen style={styles.flush}>
      {conversation.notice && <AppText tone="danger" style={styles.notice}>{conversation.notice}</AppText>}
      <MessageList
        messages={conversation.messages}
        onFeedback={sendFeedback}
        header={conversation.nextCursor ? (
          <Button
            variant="secondary"
            title="Load older messages"
            accessibilityLabel="Load older messages"
            loading={conversation.olderLoading}
            onPress={conversation.loadOlder}
          />
        ) : undefined}
        empty={<AppText tone="muted">This conversation has no messages yet.</AppText>}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flush: { padding: 0 },
  centered: { justifyContent: "center", alignItems: "center" },
  stack: { gap: spacing.md },
  notice: { paddingHorizontal: spacing.lg, paddingTop: spacing.md }
});
