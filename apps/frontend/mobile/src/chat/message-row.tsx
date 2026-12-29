import { memo, useCallback } from "react";
import { StyleSheet, View } from "react-native";
import type { FeedbackReason, FeedbackValue } from "@pluto/shared/contract";
import type { Conversation, Message } from "@pluto/shared/history";
import { Answer } from "@/answer/answer";
import { conversationStore } from "@/conversations";
import { chatSlots } from "./slots";
import { UserBubble } from "./user-bubble";

type MessageRowProps = { message: Message; conversation: Conversation | undefined };

// While an answer streams only its own message changes, so the other rows are skipped.
export const MessageRow = memo(
  function MessageRow({ message, conversation }: MessageRowProps) {
    const { DocumentMessage, GroupMessage } = chatSlots;
    const isGroup = conversation?.type === "group";
    if (message.caseReference) {
      if (DocumentMessage && message.caseReference.extractedTextOnly && !isGroup && !message.caseReference.groupId) return <DocumentMessage message={message} />;
      return <UserBubble text="Case analysis. Open it on the Medeula website." />;
    }
    if (isGroup && conversation && GroupMessage) return <GroupMessage message={message} conversation={conversation} />;
    return message.role === "user" ? <UserBubble text={message.text} /> : <MessageAnswer message={message} />;
  },
  (before, after) => before.message === after.message && before.conversation?.type === after.conversation?.type
    && (after.conversation?.type !== "group" || before.conversation === after.conversation)
);

// An answer with its feedback buttons, as saved in the open chat.
export function MessageAnswer({ message }: { message: Message }) {
  const { id } = message;
  const onFeedback = useCallback((value: FeedbackValue, reason?: FeedbackReason) => void conversationStore.sendFeedback(id, value, reason), [id]);
  return (
    <View style={styles.answer}>
      <Answer
        sections={message.sections}
        includeWeb={message.includeWeb}
        loading={message.status === "loading"}
        feedback={message.feedback}
        reason={message.feedbackReason}
        onFeedback={onFeedback}
      />
    </View>
  );
}

const styles = StyleSheet.create({ answer: { marginBottom: 35 } });
