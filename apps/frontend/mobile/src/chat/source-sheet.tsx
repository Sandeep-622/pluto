import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Source } from "@pluto/shared/contract";
import { AppText, Button } from "@/ui";
import { radius, spacing, useTheme } from "@/theme";
import { openWebSource } from "./open-source";

type SourceSheetProps = {
  source: Source | null;
  onClose: () => void;
};

// Bottom sheet with a citation's details. Book sources show their page and passage; web sources show their URL.
export function SourceSheet({ source, onClose }: SourceSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={source !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close source details" onPress={onClose} style={styles.backdrop} />
      <View style={[styles.sheet, { backgroundColor: theme.colors.background, borderColor: theme.colors.border, paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
        {source && <SourceDetails source={source} onClose={onClose} />}
      </View>
    </Modal>
  );
}

function SourceDetails({ source, onClose }: { source: Source; onClose: () => void }) {
  const title = source.title.replace(/\.pdf$/i, "");
  return (
    <>
      <AppText variant="label" tone="muted">{source.kind === "web" ? "Web" : "Book"} {source.id}</AppText>
      <AppText variant="heading" accessibilityRole="header">{title}</AppText>
      {source.kind === "books" ? (
        <>
          {source.physicalPage !== undefined && <AppText variant="caption" tone="muted">Physical PDF page {source.physicalPage}</AppText>}
          <ScrollView style={styles.excerpt}>
            <AppText selectable>{source.excerpt ?? "Source excerpt not available for this reference."}</AppText>
          </ScrollView>
        </>
      ) : (
        <>
          <AppText variant="caption" tone="muted" selectable>{source.url}</AppText>
          {source.url.startsWith("https://") && (
            <Button title="Open source" accessibilityLabel="Open this source in your browser" onPress={() => openWebSource(source.url)} />
          )}
        </>
      )}
      <Button variant="secondary" title="Close" accessibilityLabel="Close source details" onPress={onClose} />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0, 0, 0, 0.4)" },
  sheet: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: "70%"
  },
  excerpt: { maxHeight: 280 }
});
