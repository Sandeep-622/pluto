import { useEffect } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import type { RoomMember } from "@pluto/shared/contract";
import type { Conversation } from "@pluto/shared/history";
import { layout, radius, textStyle, useTheme } from "@/theme";
import { AppText, Button, IconButton, useConfirm } from "@/ui";
import { canRemoveMember } from "./room-roster";
import { members as actions, stay, useRoster } from "./runtime";
import { TopPanel } from "./top-panel";
import { useLeaveGroup } from "./use-leave-group";

type GroupProps = { conversation: Conversation };

// The Members button in the top bar.
export function GroupActions({ conversation }: GroupProps) {
  const open = useRoster((roster) => roster.panelOpen);
  const { colors } = useTheme();
  return (
    <IconButton
      icon="users"
      iconSize={17}
      color={open ? colors.ink : colors.muted}
      label={`Members (${conversation.memberCount ?? 1})`}
      expanded={open}
      testID="group-members"
      onPress={() => actions.setPanelOpen(!open)}
    />
  );
}

export function GroupPanel({ conversation }: GroupProps) {
  const open = useRoster((roster) => roster.panelOpen && roster.roomId === conversation.id);
  // The panel itself is drawn above the provider that useConfirm needs.
  const confirm = useConfirm();
  const leave = useLeaveGroup();
  if (!open) return null;

  async function remove(member: RoomMember) {
    const here = stay();
    const agreed = await confirm({
      title: `Remove ${member.displayName} from this study group?`,
      message: "They lose access now and can rejoin only after you unblock them.",
      confirmLabel: "Remove",
      danger: true
    });
    if (agreed && here()) await actions.removeMember(member);
  }

  return (
    <TopPanel onClose={() => actions.setPanelOpen(false)} label="Study group members" testID="members-panel" contentStyle={styles.panel}>
      <Members conversation={conversation} onRemove={(member) => void remove(member)} onLeave={() => void leave(conversation.id)} />
    </TopPanel>
  );
}

type MembersProps = GroupProps & { onRemove: (member: RoomMember) => void; onLeave: () => void };

function Members({ conversation, onRemove, onLeave }: MembersProps) {
  const { members, blocks, busyUserId, notice, error, copiedId } = useRoster((roster) => roster);
  const isOwner = conversation.role === "owner";
  const busy = busyUserId !== null;

  // iOS has no live regions.
  useEffect(() => {
    if (Platform.OS === "ios" && (notice || error)) AccessibilityInfo.announceForAccessibility(notice || error);
  }, [notice, error]);

  return (
    <>
      <View style={styles.rows}>
        {members.length === 0 ? <AppText variant="label" tone="muted">Loading members...</AppText> : null}
        {members.map((member) => (
          <PersonRow
            key={member.userId}
            name={member.displayName}
            owner={member.role === "owner"}
            action={canRemoveMember(isOwner, member) ? { title: "Remove", label: `Remove ${member.displayName} from this study group`, testID: `remove-${member.userId}`, disabled: busy, onPress: () => onRemove(member) } : undefined}
          />
        ))}
      </View>
      {isOwner && blocks.length ? (
        <View style={styles.rows}>
          <AppText variant="caption" tone="muted">Removed members can rejoin only after you unblock them.</AppText>
          {blocks.map((block) => (
            <PersonRow
              key={block.userId}
              name={block.displayName}
              removed
              action={{ title: "Unblock", label: `Unblock ${block.displayName} so they can join again`, testID: `unblock-${block.userId}`, disabled: busy, onPress: () => void actions.unblock(block) }}
            />
          ))}
        </View>
      ) : null}
      {notice ? <AppText variant="caption" tone="accent" accessibilityLiveRegion="polite" testID="members-notice">{notice}</AppText> : null}
      {error ? <AppText variant="caption" tone="danger" accessibilityRole="alert" testID="members-error">{error}</AppText> : null}
      <View style={styles.actions}>
        <Button small variant="secondary" title={copiedId === conversation.id ? "Link copied!" : "Invite members"} testID="invite-members" onPress={() => void actions.copyInvite(conversation.id)} />
        <Button small variant="danger" title="Leave group" testID="leave-group" onPress={onLeave} />
      </View>
    </>
  );
}

type RowAction = { title: string; label: string; testID: string; disabled: boolean; onPress: () => void };

function PersonRow({ name, owner = false, removed = false, action }: { name: string; owner?: boolean; removed?: boolean; action?: RowAction }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.person, { borderColor: colors.line, borderStyle: removed ? "dashed" : "solid" }]}>
      <AppText variant="label" font="regular" tone={removed ? "muted" : "default"} numberOfLines={2} style={styles.name}>{name}</AppText>
      {owner ? (
        // The accent at 14%, as on the web.
        <View style={[styles.owner, { backgroundColor: `${colors.accent}24` }]}><AppText style={[styles.ownerText, { color: colors.accent }]}>Owner</AppText></View>
      ) : null}
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityState={{ disabled: action.disabled }}
          testID={action.testID}
          disabled={action.disabled}
          onPress={action.onPress}
          style={({ pressed }) => [
            styles.action,
            { borderColor: colors.line, backgroundColor: pressed ? colors.surfaceHover : colors.surface, opacity: action.disabled ? 0.55 : 1 }
          ]}
        >
          <AppText variant="label" font="regular">{action.title}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { paddingVertical: 10, paddingHorizontal: 16, gap: 8 },
  rows: { gap: 6 },
  person: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: radius.xl, paddingVertical: 4, paddingRight: 6, paddingLeft: 14 },
  name: { flex: 1 },
  owner: { borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 3 },
  ownerText: textStyle("medium", 10.5, 1.2),
  action: { minHeight: layout.touch, justifyContent: "center", borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 14 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }
});
