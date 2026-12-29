import { StyleSheet, View } from "react-native";
import { useTheme } from "@/theme";
import { AppText, Icon, IconButton } from "@/ui";
import { documentChat, useDocuments } from "./runtime";

// The chosen file, above the composer.
export function Attachment() {
  const { colors } = useTheme();
  const attachment = useDocuments((state) => state.attachment);
  if (!attachment) return null;
  return (
    <View style={styles.row} testID="attachment">
      <Icon name="paperclip" size={14} color={colors.ink} />
      <AppText variant="caption" numberOfLines={2} ellipsizeMode="middle" style={styles.name}>{attachment.name}</AppText>
      <IconButton icon="close" iconSize={14} size={32} label="Remove document" testID="remove-attachment" onPress={documentChat.removeAttachment} />
    </View>
  );
}

const styles = StyleSheet.create({
  // The negative margin puts the icon, not its larger button, at the edge.
  row: { flexDirection: "row", alignItems: "center", gap: 8, marginRight: -9 },
  name: { flex: 1 }
});
