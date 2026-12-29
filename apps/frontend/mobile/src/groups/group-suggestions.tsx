import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { activeMentionQuery, insertMention, mentionOptions, type MentionOption } from "@pluto/shared/mentions";
import { useConversations } from "@/conversations";
import { layout, radius, useTheme } from "@/theme";
import { AppText } from "@/ui";
import { GroupAvatar, MedeulaAvatar } from "./group-avatar";
import { sender, useRoster } from "./runtime";

type GroupSuggestionsProps = { text: string; caret: number; onReplace: (text: string, caret: number) => void };

// The members and Medeula that fit the @word being typed, above the composer.
export function GroupSuggestions({ text, caret, onReplace }: GroupSuggestionsProps) {
  const { colors, shadows } = useTheme();
  const members = useRoster((roster) => roster.members);
  const viewerId = useConversations((state) => state.viewerId);
  // Where the @ of the last pick starts. A name can go on after a space, so the finished mention would open the list again.
  const [pickedAt, setPickedAt] = useState<number | null>(null);
  if (pickedAt !== null && text.charAt(pickedAt) !== "@") setPickedAt(null);

  const query = activeMentionQuery(text, caret);
  const options = query && query.start !== pickedAt ? mentionOptions(members.filter((member) => member.userId !== viewerId), query.query) : [];
  if (!query || !options.length) return null;

  function pick(option: MentionOption) {
    if (!query) return;
    const next = insertMention(text, query, caret, option.label);
    if (option.kind === "member") sender.pickMention({ userId: option.userId, label: option.label });
    setPickedAt(query.start);
    onReplace(next.text, next.caret);
  }

  return (
    <View testID="mention-list" accessibilityLabel="Mention a member" style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.line, boxShadow: shadows.menu }]}>
      <ScrollView keyboardShouldPersistTaps="always" contentContainerStyle={styles.content}>
        {options.map((option) => {
          const isMedeula = option.kind === "medeula";
          return (
            <Pressable
              key={isMedeula ? "medeula" : option.userId}
              testID={isMedeula ? "mention-medeula" : `mention-${option.userId}`}
              accessibilityRole="button"
              accessibilityLabel={isMedeula ? "Mention Medeula, ask the AI" : `Mention ${option.label}`}
              onPress={() => pick(option)}
              style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.surfaceHover }]}
            >
              {isMedeula ? <MedeulaAvatar /> : <GroupAvatar name={option.label} picture={option.picture} />}
              <AppText variant="label" font="regular" numberOfLines={1} style={styles.name}>{isMedeula ? "Medeula" : option.label}</AppText>
              {isMedeula ? <AppText variant="caption" tone="muted">Ask the AI</AppText> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // Over the messages, so they do not move when the list opens. A percentage leaves out the parent's padding, 20 points in
  // the composer's area, so the margin adds it back.
  list: { position: "absolute", left: layout.chatPadding, right: layout.chatPadding, bottom: "100%", marginBottom: 20, maxHeight: 260, borderWidth: 1, borderRadius: radius.xl },
  content: { padding: 6 },
  option: { minHeight: layout.touch, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 6 },
  name: { flex: 1 }
});
