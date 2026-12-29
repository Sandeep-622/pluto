import { useRef, useState } from "react";
import { KeyboardController } from "react-native-keyboard-controller";
import { ComposerPill } from "@/chat/composer-pill";
import { useConversations } from "@/conversations";
import { Menu, type MenuItem, type ViewRef } from "@/ui";
import { documentChat, useDocuments } from "./runtime";

const items: MenuItem[] = [
  { key: "photos", label: "Photo library", onPress: () => void documentChat.choose("photos") },
  { key: "camera", label: "Camera", onPress: () => void documentChat.choose("camera") },
  { key: "files", label: "Files", onPress: () => void documentChat.choose("files") }
];

export function AttachButton({ disabled }: { disabled: boolean }) {
  const button = useRef<ViewRef>(null);
  const [open, setOpen] = useState(false);
  const enabled = useDocuments((state) => state.enabled);
  const availability = useDocuments((state) => state.availability);
  const cloudAvailable = useConversations((state) => state.cloudAvailable);
  const reason = availability || (cloudAvailable ? "" : "Conversation storage is unavailable.");

  // The composer moves down as the keyboard closes, so the menu waits for its button to settle.
  async function openMenu() {
    await KeyboardController.dismiss();
    setOpen(true);
  }

  return (
    <>
      <ComposerPill
        ref={button}
        icon="paperclip"
        label="Attach"
        // The web shows the reason as a tooltip.
        accessibilityLabel={reason ? `Attach document. ${reason}` : "Attach document"}
        testID="attach-button"
        expanded={open}
        disabled={disabled || !enabled || !cloudAvailable}
        onPress={() => void openMenu()}
      />
      <Menu open={open} onClose={() => setOpen(false)} anchor={button} side="top" items={items} accessibilityLabel="Attach one PDF or photo to your question" />
    </>
  );
}
