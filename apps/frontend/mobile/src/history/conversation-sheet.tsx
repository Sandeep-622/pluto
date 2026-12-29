import { useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import type { ConversationRow } from "@/history/conversation-view";
import { validateConversationTitle } from "@/history/conversation-view";
import { removeCopy } from "@/history/history-messages";
import { radius, spacing, useTheme } from "@/theme";
import { AppText, Button, Card } from "@/ui";

export type SheetState = { mode: "actions" | "rename"; row: ConversationRow } | null;

type ConversationSheetProps = {
  sheet: SheetState;
  onClose: () => void;
  onStartRename: (row: ConversationRow) => void;
  onRemove: (row: ConversationRow) => void;
  onSaveRename: (row: ConversationRow, title: string) => Promise<string | undefined>;
};

// The action list is a plain overlay, not a Modal, so the delete confirmation (an Alert) never opens over a native
// Modal that is still closing. Rename is a Modal because it needs the keyboard.
export function ConversationSheet({ sheet, onClose, onStartRename, onRemove, onSaveRename }: ConversationSheetProps) {
  return (
    <>
      {sheet?.mode === "actions" ? (
        <ActionOverlay row={sheet.row} onRename={onStartRename} onRemove={onRemove} onCancel={onClose} />
      ) : null}
      <Modal transparent animationType="fade" visible={sheet?.mode === "rename"} onRequestClose={onClose}>
        {/* Padding lifts the form above the keyboard while the name field is focused. */}
        <KeyboardAvoidingView style={styles.modalLayer} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close rename" onPress={onClose} style={styles.backdrop} />
          {sheet?.mode === "rename" ? <RenameForm row={sheet.row} onSave={onSaveRename} onCancel={onClose} /> : null}
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

type ActionOverlayProps = {
  row: ConversationRow;
  onRename: (row: ConversationRow) => void;
  onRemove: (row: ConversationRow) => void;
  onCancel: () => void;
};

function ActionOverlay({ row, onRename, onRemove, onCancel }: ActionOverlayProps) {
  const copy = removeCopy(row.isGroup);
  function confirmRemove() {
    Alert.alert(copy.title, copy.message, [
      { text: "Cancel", style: "cancel" },
      { text: copy.action, style: "destructive", onPress: () => onRemove(row) }
    ]);
  }
  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <Pressable accessibilityRole="button" accessibilityLabel="Close options" onPress={onCancel} style={styles.backdrop} />
      <Card style={styles.card}>
        <AppText variant="heading" numberOfLines={2}>
          {row.title}
        </AppText>
        {row.canRename ? (
          <Button
            title="Rename"
            variant="secondary"
            accessibilityLabel={`Rename ${row.title}`}
            onPress={() => onRename(row)}
          />
        ) : null}
        <Button title={copy.action} variant="danger" accessibilityLabel={`${copy.action}: ${row.title}`} onPress={confirmRemove} />
        <Button title="Cancel" variant="secondary" accessibilityLabel="Cancel" onPress={onCancel} />
      </Card>
    </View>
  );
}

type RenameFormProps = {
  row: ConversationRow;
  onSave: (row: ConversationRow, title: string) => Promise<string | undefined>;
  onCancel: () => void;
};

function RenameForm({ row, onSave, onCancel }: RenameFormProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState(row.title);
  const [failure, setFailure] = useState("");
  const [saving, setSaving] = useState(false);
  const check = validateConversationTitle(draft);
  const canSave = check.ok && check.title !== row.title && !saving;

  async function save() {
    if (!check.ok || !canSave) return;
    setSaving(true);
    setFailure("");
    const message = await onSave(row, check.title);
    // On success the parent closes this form, so there is nothing left to update.
    if (message) {
      setFailure(message);
      setSaving(false);
    }
  }

  function changeDraft(text: string) {
    setDraft(text);
    setFailure("");
  }

  const message = failure || (check.ok ? "" : check.message);
  return (
    <Card style={styles.card}>
      <AppText variant="heading">Rename chat</AppText>
      <TextInput
        accessibilityLabel="Chat name"
        value={draft}
        onChangeText={changeDraft}
        maxLength={100}
        autoFocus
        editable={!saving}
        returnKeyType="done"
        onSubmitEditing={() => void save()}
        placeholder="Chat name"
        placeholderTextColor={theme.colors.textMuted}
        style={[styles.input, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.background }]}
      />
      {message ? (
        <AppText variant="caption" tone={failure ? "danger" : "muted"} accessibilityLiveRegion="polite">
          {message}
        </AppText>
      ) : null}
      <Button title="Save" accessibilityLabel="Save chat name" loading={saving} disabled={!canSave} onPress={() => void save()} />
      <Button title="Cancel" variant="secondary" accessibilityLabel="Cancel" disabled={saving} onPress={onCancel} />
    </Card>
  );
}

const styles = StyleSheet.create({
  overlay: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: "flex-end" },
  modalLayer: { flex: 1, justifyContent: "flex-end" },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(0, 0, 0, 0.4)" },
  card: { margin: spacing.md, marginBottom: spacing.xl, gap: spacing.sm },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: 16
  }
});
