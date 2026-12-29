import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { setStringAsync } from "expo-clipboard";
import type { FeedbackValue } from "@pluto/shared/contract";
import { AppText } from "@/ui";
import { spacing } from "@/theme";
import { FEEDBACK_FAILED } from "./errors";
import { ActionChip } from "./action-chip";
import { answerText } from "./messages";
import type { ChatMessage } from "./types";

type FeedbackActionsProps = {
  message: ChatMessage;
  onFeedback: (message: ChatMessage, value: FeedbackValue) => void;
};

export function FeedbackActions({ message, onFeedback }: FeedbackActionsProps) {
  return (
    <View style={styles.row}>
      <ActionChip
        label="Helpful"
        accessibilityLabel="Mark this answer helpful"
        selected={message.feedback === "helpful"}
        onPress={() => onFeedback(message, "helpful")}
      />
      <ActionChip
        label="Not helpful"
        accessibilityLabel="Mark this answer not helpful"
        selected={message.feedback === "not_helpful"}
        onPress={() => onFeedback(message, "not_helpful")}
      />
      <CopyChip text={answerText(message)} />
      {message.feedback && <AppText variant="caption" tone="muted">Thanks for the feedback.</AppText>}
      {message.feedbackError && <AppText variant="caption" tone="danger">{FEEDBACK_FAILED}</AppText>}
    </View>
  );
}

function CopyChip({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      if (await setStringAsync(text)) setCopied(true);
    } catch {
      // The clipboard is unavailable. The answer stays on screen to select by hand.
    }
  }

  return <ActionChip label={copied ? "Copied" : "Copy"} accessibilityLabel="Copy this answer" onPress={() => void copy()} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm }
});
