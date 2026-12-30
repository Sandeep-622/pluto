import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { Conversation } from "@pluto/shared/history";
import { layout, textStyle } from "@/theme";
import { AppText } from "@/ui";
import { members, useRoster } from "./runtime";

export function GroupWelcome({ conversation }: { conversation: Conversation }) {
  const copied = useRoster((roster) => roster.copiedId === conversation.id);
  return (
    // Scrolls when the keyboard leaves too little room, so it never runs under the top bar.
    <ScrollView style={styles.fit} contentContainerStyle={styles.welcome} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false} showsVerticalScrollIndicator={false} testID="group-welcome">
      <AppText accessibilityRole="header" style={[styles.title, styles.centered]} numberOfLines={3} adjustsFontSizeToFit>{conversation.title}</AppText>
      <AppText tone="copy" style={[styles.description, styles.centered]}>
        {"Discuss cases and concepts together.\nTag "}
        <AppText tone="copy" font="semibold" style={styles.description}>@medeula</AppText>
        {" in any message whenever you want a grounded reference."}
      </AppText>
      <View style={styles.note}>
        <AppText tone="faint" style={styles.small}>Share the invite link so members can join.</AppText>
        {/* The composer starts right below, so the touch area reaches up. */}
        <Pressable accessibilityRole="button" testID="welcome-invite" hitSlop={{ top: 29, left: 8, right: 8 }} onPress={() => void members.copyInvite(conversation.id)}>
          <AppText tone="accent" style={[styles.small, styles.link]}>{copied ? "Link copied!" : "Copy invite link"}</AppText>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fit: { flexGrow: 0, flexShrink: 1 },
  welcome: { alignItems: "center", paddingHorizontal: layout.chatPadding },
  title: { ...textStyle("light", 43, 1.05, -0.045), marginBottom: 20 },
  centered: { textAlign: "center" },
  description: textStyle("regular", 12, 1.95),
  note: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 8, marginTop: 17 },
  small: textStyle("regular", 10, 1.5),
  link: { textDecorationLine: "underline" }
});
