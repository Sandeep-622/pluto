import { StyleSheet, View } from "react-native";
import { radius, useTheme } from "@/theme";
import { AppText } from "@/ui";

export function UserBubble({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View testID="user-message" style={[styles.bubble, { backgroundColor: colors.userBubble }]}>
      <AppText selectable>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { alignSelf: "flex-end", maxWidth: "78%", marginBottom: 26, borderRadius: radius.bubble, paddingHorizontal: 20, paddingVertical: 11 }
});
