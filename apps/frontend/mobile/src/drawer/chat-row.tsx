import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { conversationStore } from "@/conversations";
import { layout, radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon } from "@/ui";
import type { ChatKind } from "./chat-lists";
import { RenameField } from "./rename-field";
import { SelectMark } from "./select-mark";

type ChatRowProps = {
  id: string;
  kind: ChatKind;
  title: string;
  active: boolean;
  pinned: boolean;
  unread: boolean;
  disabled: boolean;
  renaming: boolean;
  // Undefined when this list is not being selected from.
  checked: boolean | undefined;
  // 0 to 1 while the selection marks slide in.
  selecting: SharedValue<number>;
  onPress: (kind: ChatKind, id: string) => void;
  onSelect: (kind: ChatKind, id: string) => void;
  onRenamed: () => void;
};

const markSpace = 28;

// Memoised: the list is redrawn for every piece of a streaming answer.
export const ChatRow = memo(function ChatRow({ id, kind, title, active, pinned, unread, disabled, renaming, checked, selecting, onPress, onSelect, onRenamed }: ChatRowProps) {
  const { colors } = useTheme();
  const picking = checked !== undefined;
  const markStyle = useAnimatedStyle(() => ({
    opacity: selecting.value,
    transform: [{ translateX: -6 * (1 - selecting.value) }, { scale: 0.6 + 0.4 * selecting.value }]
  }));
  const textStyleMoved = useAnimatedStyle(() => ({ transform: [{ translateX: markSpace * selecting.value }] }));
  return (
    <View>
      <Pressable
        testID={`chat-${id}`}
        accessibilityRole={picking ? "checkbox" : "button"}
        accessibilityLabel={[title, pinned && "pinned", unread && "unread messages"].filter(Boolean).join(", ")}
        accessibilityState={picking ? { checked, disabled } : { selected: active, disabled }}
        accessibilityActions={picking ? undefined : [{ name: "select", label: "Select" }]}
        onAccessibilityAction={() => onSelect(kind, id)}
        disabled={disabled}
        onPress={() => onPress(kind, id)}
        onLongPress={() => onSelect(kind, id)}
        style={({ pressed }) => [
          styles.row,
          { opacity: disabled ? 0.48 : 1 },
          pressed && { backgroundColor: colors.surfaceHover },
          active && { backgroundColor: colors.sidebarSelected },
          checked && { backgroundColor: colors.surfaceSelect }
        ]}
      >
        <Animated.View style={[styles.mark, markStyle]}><SelectMark checked={checked === true} /></Animated.View>
        <Animated.View style={[styles.text, picking && styles.besideMark, textStyleMoved]}>
          <AppText numberOfLines={1} style={styles.title}>{title}</AppText>
          {pinned ? <Icon name="pin" size={17} color={colors.copy} /> : null}
          {unread ? <View testID={`unread-${id}`} style={[styles.dot, { backgroundColor: colors.accent }]} /> : null}
        </Animated.View>
      </Pressable>
      {renaming ? (
        <RenameField
          title={title}
          style={styles.field}
          onFinish={(next) => {
            onRenamed();
            void conversationStore.renameConversation(id, next);
          }}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { minHeight: layout.touch, justifyContent: "center", marginHorizontal: layout.drawerRowInset, paddingLeft: layout.drawerPadding - layout.drawerRowInset, paddingRight: 13, borderRadius: radius.lg, overflow: "hidden" },
  mark: { position: "absolute", left: 8 },
  text: { flexDirection: "row", alignItems: "center", gap: 12 },
  besideMark: { paddingRight: markSpace },
  title: { flexShrink: 1, ...textStyle("regular", 14, 1.2) },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  field: { left: layout.drawerRowInset + 3, right: layout.drawerRowInset + 3, top: 3, bottom: 3 }
});
