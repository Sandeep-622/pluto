import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme";
import { Icon } from "./icon";
import { AppText } from "./text";

type NoticeProps = { message: string; tone?: "warning" | "danger"; onDismiss?: () => void };

// The web's inline message bar above the composer and inside cards.
export function Notice({ message, tone = "warning", onDismiss }: NoticeProps) {
  const { colors } = useTheme();
  const text = tone === "danger" ? colors.dangerText : colors.warningText;
  return (
    <View testID="notice" accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.bar, { backgroundColor: tone === "danger" ? colors.dangerBg : colors.noticeBg }]}>
      <AppText variant="caption" style={[styles.text, { color: text }]}>{message}</AppText>
      {onDismiss ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss message" testID="dismiss-message" hitSlop={15} onPress={onDismiss}>
          <Icon name="close" size={14} color={text} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 5, paddingHorizontal: 13, paddingVertical: 10 },
  text: { flex: 1 }
});
