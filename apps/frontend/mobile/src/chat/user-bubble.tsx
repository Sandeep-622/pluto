import { StyleSheet, View } from "react-native";
import { AppText } from "@/ui";
import { radius, spacing, useTheme } from "@/theme";
import type { ChatMessage } from "./types";

export function UserBubble({ message }: { message: ChatMessage }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <View style={[styles.bubble, { backgroundColor: theme.colors.surface }]}>
        {!message.includeWeb && <AppText variant="caption" tone="muted">Books only</AppText>}
        <AppText selectable>{message.text}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: "flex-end" },
  bubble: {
    maxWidth: "85%",
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.xs
  }
});
