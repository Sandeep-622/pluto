import { Pressable, StyleSheet, View } from "react-native";
import type { Conversation } from "@pluto/shared/history";
import { layout, textStyle } from "@/theme";
import { AppText } from "@/ui";
import { members, useRoster } from "./runtime";

export function GroupWelcome({ conversation }: { conversation: Conversation }) {
  const copied = useRoster((roster) => roster.copiedId === conversation.id);
  return (
    <View style={styles.welcome} testID="group-welcome">
      <AppText accessibilityRole="header" style={[styles.title, styles.centered]} numberOfLines={3} adjustsFontSizeToFit>{conversation.title}</AppText>
      <AppText tone="copy" style={[styles.description, styles.centered]}>
        {"Discuss cases and concepts together.\nTag "}
        <AppText tone="copy" font="semibold" style={styles.description}>@medeula</AppText>
        {" in any message whenever you want a grounded reference."}
      </AppText>
      <View style={styles.note}>
        <AppText variant="caption" tone="faint">Share the invite link so members can join.</AppText>
        <Pressable accessibilityRole="button" testID="welcome-invite" hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }} onPress={() => void members.copyInvite(conversation.id)}>
          <AppText variant="caption" tone="accent" style={styles.link}>{copied ? "Link copied!" : "Copy invite link"}</AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  welcome: { alignItems: "center", paddingHorizontal: layout.chatPadding, paddingBottom: 24 },
  title: { ...textStyle("light", 43, 1.05, -0.045), marginBottom: 20 },
  centered: { textAlign: "center" },
  description: textStyle("regular", 12, 1.95),
  note: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 8, marginTop: 17 },
  link: { textDecorationLine: "underline" }
});
