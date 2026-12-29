import { StyleSheet, View } from "react-native";
import type { FeedbackValue, Source } from "@pluto/shared/contract";
import { AppText } from "@/ui";
import { spacing } from "@/theme";
import { AnswerSection, WaitingLine } from "./answer-section";
import { FeedbackActions } from "./feedback-actions";
import type { ChatMessage } from "./types";

type AnswerViewProps = {
  message: ChatMessage;
  onFeedback: (message: ChatMessage, value: FeedbackValue) => void;
  onCitation: (source: Source) => void;
};

// The assistant bubble: a byline, each section's text and sources, the message-level notice, then feedback once complete.
export function AnswerView({ message, onFeedback, onCitation }: AnswerViewProps) {
  const { sections, status } = message;
  return (
    <View style={styles.answer}>
      <AppText variant="label" tone="muted">{message.includeWeb ? "Medeula" : "Medeula, books only"}</AppText>
      {sections.length === 0 && status === "loading" && <WaitingLine text="Finding supporting sources..." />}
      {sections.map((section) => <AnswerSection key={section.kind} section={section} onCitation={onCitation} />)}
      {message.notice && <AppText tone="danger" accessibilityLiveRegion="polite">{message.notice}</AppText>}
      {status === "stopped" && sections.length === 0 && <AppText tone="muted">Response stopped.</AppText>}
      {status === "complete" && <FeedbackActions message={message} onFeedback={onFeedback} />}
    </View>
  );
}

const styles = StyleSheet.create({
  answer: { gap: spacing.sm, paddingVertical: spacing.xs }
});
