import { memo } from "react";
import { StyleSheet, View } from "react-native";
import type { Conversation, Message } from "@pluto/shared/history";
import { splitMentions } from "@pluto/shared/mentions";
import { MessageAnswer } from "@/chat/message-row";
import { useConversations } from "@/conversations";
import { radius, textStyle, useTheme } from "@/theme";
import { AppText } from "@/ui";
import { GroupAvatar } from "./group-avatar";
import { GroupCalculator } from "./group-calculator";
import { groupMessageKind, mentionLabels } from "./group-names";
import { useRoster } from "./runtime";

type GroupMessageProps = { message: Message; conversation: Conversation };

// The conversation object changes with every message, so only what is used here is compared.
export const GroupMessage = memo(
  function GroupMessage({ message, conversation }: GroupMessageProps) {
    const viewerId = useConversations((state) => state.viewerId);
    const kind = groupMessageKind(message, viewerId);
    if (kind === "medeula") return <MessageAnswer message={message} />;
    const own = kind === "mine";
    const name = message.senderName || "Member";
    if (message.calc) {
      return <GroupCalculator message={message} roomId={conversation.id} byline={own ? "You opened this" : `${name} opened this`} canDelete={own || conversation.role === "owner"} />;
    }
    return own ? <OwnMessage message={message} /> : <MemberMessage message={message} name={name} />;
  },
  (before, after) => before.message === after.message && before.conversation.id === after.conversation.id && before.conversation.role === after.conversation.role
);

function OwnMessage({ message }: { message: Message }) {
  const { colors } = useTheme();
  return (
    <View testID="group-message-mine" style={[styles.bubble, styles.own, { backgroundColor: colors.userBubble }]}>
      {/* The accent at 30%, as on the web. */}
      <MessageText message={message} highlight={`${colors.accent}4d`} />
    </View>
  );
}

function MemberMessage({ message, name }: { message: Message; name: string }) {
  const { colors } = useTheme();
  const picture = useRoster((roster) => roster.members.find((member) => member.userId === message.senderId)?.picture);
  return (
    <View testID="group-message-member" style={styles.member}>
      <View style={styles.avatar}><GroupAvatar name={name} picture={picture} /></View>
      <View style={styles.body}>
        <AppText tone="copy" style={styles.sender}>{name}</AppText>
        <View style={[styles.bubble, { backgroundColor: colors.memberBubble }]}>
          <MessageText message={message} highlight={colors.surfaceActive} />
        </View>
      </View>
    </View>
  );
}

function MessageText({ message, highlight }: { message: Message; highlight: string }) {
  const members = useRoster((roster) => roster.members);
  return (
    <AppText selectable>
      {splitMentions(message.text, mentionLabels(message.mentions, members)).map((segment, index) => segment.mention
        ? <AppText key={index} tone="accent" font="semibold" style={{ backgroundColor: highlight }}>{segment.text}</AppText>
        : segment.text)}
    </AppText>
  );
}

const styles = StyleSheet.create({
  bubble: { borderRadius: radius.bubble, paddingHorizontal: 20, paddingVertical: 11 },
  own: { alignSelf: "flex-end", maxWidth: "78%", marginBottom: 22 },
  member: { flexDirection: "row", alignItems: "flex-end", gap: 10, marginBottom: 22 },
  avatar: { marginBottom: 6 },
  body: { flexShrink: 1, maxWidth: "78%", alignItems: "flex-start" },
  sender: { ...textStyle("medium", 12, 1.5), marginBottom: 4, marginLeft: 12 }
});
