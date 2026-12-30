import { Pressable, StyleSheet, View } from "react-native";
import type { Message } from "@pluto/shared/history";
import { openSource } from "@/answer/open-source";
import { config } from "@/config";
import { layout, radius, useTheme } from "@/theme";
import { AppText } from "@/ui";

type CaseReference = NonNullable<Message["caseReference"]>;

// A case made on the web's case page. It opens there, in the browser.
export function CaseLink({ reference: { id, groupId } }: { reference: CaseReference }) {
  const { colors } = useTheme();
  const url = config.webOrigin && `${config.webOrigin}/cases/?caseId=${encodeURIComponent(id)}${groupId ? `&groupId=${encodeURIComponent(groupId)}` : ""}`;
  return (
    <View testID="case-link" style={[styles.bubble, { backgroundColor: colors.userBubble }]}>
      <AppText>Case analysis. Current permission is required; deleted, expired or withdrawn cases are unavailable.</AppText>
      {url ? (
        <Pressable accessibilityRole="link" testID="open-case" onPress={() => openSource(url)} style={styles.link}>
          <AppText tone="accent">Open case</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { alignSelf: "flex-end", maxWidth: "78%", marginBottom: 26, borderRadius: radius.bubble, paddingHorizontal: 20, paddingTop: 11, paddingBottom: 11 },
  link: { alignSelf: "flex-start", minHeight: layout.touch, justifyContent: "center" }
});
