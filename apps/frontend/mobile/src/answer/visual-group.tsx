import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { textStyle } from "@/theme";
import { AppText } from "@/ui";

export function VisualGroup({ title, note, notice, children }: { title: string; note: string; notice?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <AppText accessibilityRole="header" style={styles.title}>{title}</AppText>
      <AppText variant="caption" tone="muted" style={styles.note}>{note}</AppText>
      <View style={styles.list}>{children}</View>
      {notice ? <AppText variant="caption" tone="muted" style={styles.note}>{notice}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginTop: 22 },
  title: textStyle("semibold", 13, 1.5),
  note: { marginTop: 8, marginBottom: 12, lineHeight: 18.7 },
  list: { flexDirection: "row", flexWrap: "wrap", gap: 10 }
});
