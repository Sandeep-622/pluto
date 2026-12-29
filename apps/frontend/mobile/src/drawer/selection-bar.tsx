import { useRef, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, { FadeInUp } from "react-native-reanimated";
import { layout, useTheme } from "@/theme";
import { AppText, Icon, Menu, useBackHandler, useMotion, type IconName, type ViewRef } from "@/ui";
import { actionsFor, type Selection } from "./selection";
import { useChatActions } from "./use-chat-actions";

const appear = FadeInUp.duration(220).withInitialValues({ opacity: 0, transform: [{ translateY: -4 }] });

type SelectionBarProps = {
  selection: NonNullable<Selection>;
  unread: ReadonlySet<string>;
  disabled: boolean;
  onRename: (id: string) => void;
  onDone: () => void;
  onOpenGroupUnread: () => void;
};

// Replaces the drawer's header while chats are selected.
export function SelectionBar({ selection: { kind, ids }, unread, disabled, onRename, onDone, onOpenGroupUnread }: SelectionBarProps) {
  const { colors } = useTheme();
  const trigger = useRef<ViewRef>(null);
  const [open, setOpen] = useState(false);
  const items = useChatActions({
    ids,
    actions: actionsFor(kind, ids.length),
    unread: ids.every((id) => unread.has(id)),
    onRename: () => onRename(ids[0]),
    onDone,
    onOpenGroupUnread
  });
  // Registered after the drawer's own handler, so the back button ends the selection first.
  useBackHandler(onDone);
  return (
    <Animated.View entering={useMotion(appear)} style={styles.bar}>
      <AppText variant="heading" accessibilityRole="header" accessibilityLiveRegion="polite" numberOfLines={1} style={styles.count}>{`${ids.length} selected`}</AppText>
      <RoundButton ref={trigger} icon="more" label="Options for selected chats" testID="selection-options" disabled={disabled} color={colors.ink} background={colors.surfaceSelect} onPress={() => setOpen(true)} />
      <RoundButton icon="check" label="Done selecting" testID="selection-done" color={colors.paper} background={colors.ink} onPress={onDone} />
      <Menu open={open} onClose={() => setOpen(false)} anchor={trigger} align="end" items={items} />
    </Animated.View>
  );
}

type RoundButtonProps = { icon: IconName; label: string; testID: string; color: string; background: string; disabled?: boolean; onPress: () => void; ref?: React.Ref<ViewRef> };

function RoundButton({ icon, label, testID, color, background, disabled = false, onPress, ref }: RoundButtonProps) {
  return (
    <Pressable
      ref={ref}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { backgroundColor: background, opacity: disabled ? 0.48 : 1, transform: [{ scale: pressed ? 0.92 : 1 }] }]}
    >
      <Icon name={icon} size={18} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  count: { flex: 1 },
  round: { width: layout.touch, height: layout.touch, borderRadius: layout.touch / 2, alignItems: "center", justifyContent: "center" }
});
