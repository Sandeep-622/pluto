import { memo } from "react";
import { StyleSheet, View } from "react-native";
import type { FeedbackValue, Source } from "@pluto/shared/contract";
import { AppText } from "@/ui";
import { spacing } from "@/theme";
import { AnswerView } from "./answer-view";
import { UserBubble } from "./user-bubble";
import type { ChatMessage } from "./types";

type MessageRowProps = {
  message: ChatMessage;
  onFeedback: (message: ChatMessage, value: FeedbackValue) => void;
  onCitation: (source: Source) => void;
};

// Memoized so a streamed delta re-renders only the answer that changed.
export const MessageRow = memo(function MessageRow({ message, onFeedback, onCitation }: MessageRowProps) {
  if (message.isCaseReference) {
    return (
      <View style={styles.note}>
        <AppText variant="caption" tone="muted">Case analysis opens on the web.</AppText>
      </View>
    );
  }
  if (message.role === "user") return <UserBubble message={message} />;
  return <AnswerView message={message} onFeedback={onFeedback} onCitation={onCitation} />;
});

const styles = StyleSheet.create({
  note: { paddingVertical: spacing.xs }
});
