import { Pressable, StyleSheet, View } from "react-native";
import { radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon } from "@/ui";

export function NewMessagesButton({ count, onPress }: { count: number; onPress: () => void }) {
  const { colors, shadows } = useTheme();
  return (
    <View style={styles.layer} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        testID="new-messages"
        onPress={onPress}
        style={({ pressed }) => [styles.button, { backgroundColor: pressed ? colors.accentDeep : colors.accentSolid, boxShadow: shadows.card }]}
      >
        <View style={styles.down}><Icon name="arrow" size={14} color={colors.onAccent} /></View>
        <AppText tone="onAccent" style={styles.text}>{count === 1 ? "New message" : `${count} new messages`}</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, right: 0, bottom: 12, alignItems: "center" },
  button: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10 },
  down: { transform: [{ rotate: "180deg" }] },
  text: textStyle("medium", 13, 1)
});
