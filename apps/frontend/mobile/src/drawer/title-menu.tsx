import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { Conversation } from "@pluto/shared/history";
import { conversationStore } from "@/conversations";
import { layout } from "@/theme";
import { IconButton, Menu, type ViewRef } from "@/ui";
import { kindOf } from "./chat-lists";
import { RenameField } from "./rename-field";
import { actionsFor } from "./selection";
import { useChatActions } from "./use-chat-actions";

// The three-dot menu after the open chat's title.
export function TitleMenu({ conversation, disabled }: { conversation: Conversation; disabled: boolean }) {
  const trigger = useRef<ViewRef>(null);
  const [open, setOpen] = useState(false);
  // Kept by chat, so opening another chat ends the renaming.
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const { id, title } = conversation;
  const items = useChatActions({ ids: [id], actions: actionsFor(kindOf(conversation), 1, true), onRename: () => setRenamingId(id), closeMenu: () => setOpen(false) });

  if (renamingId === id) {
    return (
      <RenameField
        title={title}
        style={styles.field}
        onFinish={(next) => {
          setRenamingId(null);
          void conversationStore.renameConversation(id, next);
        }}
      />
    );
  }
  return (
    <View style={styles.trigger}>
      <IconButton ref={trigger} icon="more" size={26} iconSize={16} label="Chat options" testID="chat-options" expanded={open} disabled={disabled} onPress={() => setOpen(true)} />
      <Menu open={open} onClose={() => setOpen(false)} anchor={trigger} items={items} />
    </View>
  );
}

const styles = StyleSheet.create({
  // A 44 point touch area around the web's 26 point button. It reaches over the end of the title and the space
  // after it, so the title gets the same width as on the web.
  trigger: { width: layout.touch, height: layout.touch, alignItems: "center", justifyContent: "center", marginLeft: -11, marginRight: -9 },
  // Placed in the top bar's left column, over the title and just after the menu button.
  field: { left: 46, right: 0, top: 2, bottom: 2, fontSize: 15 }
});
