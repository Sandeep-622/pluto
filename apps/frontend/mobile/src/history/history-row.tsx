import { Pressable, StyleSheet, View } from "react-native";
import type { ConversationRow } from "@/history/conversation-view";
import { spacing, useTheme } from "@/theme";
import { AppText } from "@/ui";

type HistoryRowProps = {
  row: ConversationRow;
  onOpen: (row: ConversationRow) => void;
  onOptions: (row: ConversationRow) => void;
};

export function HistoryRow({ row, onOpen, onOptions }: HistoryRowProps) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: theme.colors.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${row.title}. ${row.subtitle}`}
        accessibilityHint="Opens this chat. Long press for more options."
        onPress={() => onOpen(row)}
        onLongPress={() => onOptions(row)}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      >
        <AppText variant="label" numberOfLines={1}>
          {row.title}
        </AppText>
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {row.subtitle}
        </AppText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Options for ${row.title}`}
        onPress={() => onOptions(row)}
        style={({ pressed }) => [styles.more, pressed && styles.pressed]}
      >
        <AppText variant="label" tone="muted">
          ...
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, minHeight: 56, justifyContent: "center", paddingVertical: spacing.sm, paddingRight: spacing.sm, gap: spacing.xs },
  more: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 }
});
