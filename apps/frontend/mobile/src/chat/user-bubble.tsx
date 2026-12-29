import { StyleSheet, View } from "react-native";
import { radius, useTheme } from "@/theme";
import { AppText } from "@/ui";
import type { ChatMessage } from "./types";

export function UserBubble({ message }: { message: ChatMessage }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.bubble, { backgroundColor: colors.userBubble }]}>
      <AppText selectable>{message.text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { alignSelf: "flex-end", maxWidth: "78%", borderRadius: radius.bubble, paddingHorizontal: 20, paddingVertical: 11 }
});
