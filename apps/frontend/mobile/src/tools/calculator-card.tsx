import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon, Spinner } from "@/ui";
import { CalculatorView, type CalculatorState } from "./calculator-view";
import { useCatalog } from "./catalog";

export type CalculatorCardProps = CalculatorState & {
  toolId: string;
  // Removes the person's own card.
  onClose?: () => void;
  // Groups: who opened it, such as "You opened this", and a delete button for those allowed to use it.
  byline?: string;
  onDelete?: () => void;
};

// A calculator inside a chat. An unknown tool shows nothing, as on the web.
export const CalculatorCard = memo(function CalculatorCard({ toolId, onClose, byline, onDelete, ...calculator }: CalculatorCardProps) {
  const { colors } = useTheme();
  const catalog = useCatalog();
  const tool = catalog?.find(toolId);
  if (catalog && !tool) return null;
  return (
    <View testID={`tool-card-${toolId}`} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      {byline ? <AppText style={[styles.byline, onDelete && styles.besideDelete]} tone="faint">{`${byline} · shared with the group`}</AppText> : null}
      {tool ? (
        <CalculatorView
          tool={tool}
          size="card"
          topBar={onClose ? <View style={styles.topBar}><CloseButton label="Close calculator" size={14} onPress={onClose} testID="tool-close" /></View> : undefined}
          {...calculator}
        />
      ) : (
        <View style={styles.loading}><Spinner label="Loading calculator" /></View>
      )}
      {tool && onDelete ? <View style={styles.delete}><CloseButton label={`Delete ${tool.name}`} size={16} onPress={onDelete} testID="tool-delete" /></View> : null}
    </View>
  );
});

function CloseButton({ label, size, onPress, testID }: { label: string; size: number; onPress: () => void; testID: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.close, pressed && { backgroundColor: colors.surfaceMuted }]}
    >
      <Icon name="close" size={size} color={colors.muted} />
    </Pressable>
  );
}

// The "Tools used" tab floats over the top right corner of the first card. The buttons sit beside it, or they could not be
// reached: there is nothing above that card to scroll to.
const besideTab = 40;

const styles = StyleSheet.create({
  card: { width: "100%", maxWidth: 760, alignSelf: "center", borderWidth: 1, borderRadius: radius.card, paddingVertical: 16, paddingHorizontal: 18 },
  byline: { ...textStyle("regular", 11, 1.5, 0.02), marginBottom: 8 },
  besideDelete: { marginRight: 68 },
  topBar: { flexDirection: "row", justifyContent: "flex-end", paddingRight: besideTab },
  close: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radius.md },
  delete: { position: "absolute", top: 10, right: 10 + besideTab },
  loading: { minHeight: 160, alignItems: "center", justifyContent: "center" }
});
