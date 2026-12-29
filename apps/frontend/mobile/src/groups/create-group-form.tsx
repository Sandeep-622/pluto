import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { createGroupRoom } from "@pluto/shared/chats-api";
import { AppText, Button, IconButton, Notice, TextField } from "@/ui";
import { closeCreateGroup, useCreateGroupOpen } from "./create-group-state";
import { createGroup } from "./runtime";
import { TopPanel } from "./top-panel";

const maxNameLength = 100;

export function CreateGroupForm() {
  return useCreateGroupOpen() ? <OpenForm /> : null;
}

function OpenForm() {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const title = name.trim();

  async function submit() {
    if (!title || saving) return;
    setSaving(true);
    setError("");
    const created = await createGroup((token) => createGroupRoom(token, title));
    if (created) return closeCreateGroup();
    setSaving(false);
    setError("Could not create study group. Please retry.");
  }

  return (
    <TopPanel onClose={closeCreateGroup} label="Create study group" testID="create-group-panel">
      <View style={styles.head}>
        <AppText variant="strong" accessibilityRole="header" style={styles.fill}>New study group</AppText>
        <IconButton icon="close" iconSize={14} size={28} label="Close" testID="close-create-group" onPress={closeCreateGroup} />
      </View>
      <View style={styles.form}>
        <TextField
          testID="group-name"
          accessibilityLabel="Study group name"
          placeholder="Study group name..."
          // No `value`: writing the text back while someone types fast makes the iPhone's caret fall behind the letters.
          onChangeText={setName}
          onSubmitEditing={() => void submit()}
          maxLength={maxNameLength}
          editable={!saving}
          autoFocus
          returnKeyType="done"
          style={styles.fill}
        />
        <Button title="Create" testID="submit-group" loading={saving} disabled={!title} onPress={() => void submit()} />
      </View>
      {error ? <Notice message={error} /> : null}
      <AppText variant="caption" tone="muted">Share the invite link from the top bar so members open the group chat directly.</AppText>
    </TopPanel>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  form: { flexDirection: "row", alignItems: "center", gap: 8 }
});
