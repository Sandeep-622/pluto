import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { Easing, useSharedValue, withTiming } from "react-native-reanimated";
import type { Conversation } from "@pluto/shared/history";
import type { ChatKind } from "./chat-lists";
import { ChatRow } from "./chat-row";
import type { Selection } from "./selection";

const slide = { duration: 280, easing: Easing.bezier(0.22, 1, 0.36, 1) };

type ChatSectionProps = {
  kind: ChatKind;
  chats: Conversation[];
  activeId: string | null;
  pinned: string[];
  unread?: ReadonlySet<string>;
  disabled: boolean;
  selection: Selection;
  renamingId: string | null;
  onPress: (kind: ChatKind, id: string) => void;
  onSelect: (kind: ChatKind, id: string) => void;
  onRenamed: () => void;
};

export function ChatSection({ kind, chats, activeId, pinned, unread, disabled, selection, renamingId, onPress, onSelect, onRenamed }: ChatSectionProps) {
  const selected = selection?.kind === kind ? selection.ids : null;
  const selecting = useSharedValue(0);
  const target = selected ? 1 : 0;
  useEffect(() => {
    selecting.set(withTiming(target, slide));
  }, [selecting, target]);
  return (
    <View style={styles.list}>
      {chats.map(({ id, title }) => (
        <ChatRow
          key={id}
          id={id}
          kind={kind}
          title={title}
          active={id === activeId}
          pinned={pinned.includes(id)}
          unread={unread?.has(id) ?? false}
          disabled={disabled}
          renaming={id === renamingId}
          checked={selected?.includes(id)}
          selecting={selecting}
          onPress={onPress}
          onSelect={onSelect}
          onRenamed={onRenamed}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ list: { gap: 1 } });
