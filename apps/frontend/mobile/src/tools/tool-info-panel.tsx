import { StyleSheet, View } from "react-native";
import { splitRange } from "@pluto/shared/calculators/values";
import { radius, textStyle, useTheme } from "@/theme";
import { AppText } from "@/ui";
import { useToolInfo } from "./catalog";

type ToolInfoPanelProps = { toolId: string; toolName: string; roomy: boolean };

// The "about" box under a calculator. Tools without a description show nothing, as on the web.
export function ToolInfoPanel({ toolId, toolName, roomy }: ToolInfoPanelProps) {
  const { colors } = useTheme();
  const info = useToolInfo(toolId);
  if (!info) return null;
  return (
    <View
      testID="tool-info"
      accessibilityLabel={`About ${toolName}`}
      style={[styles.panel, roomy && styles.roomy, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}
    >
      <Copy>{info.about}</Copy>
      <Heading>Instructions</Heading>
      <Copy>{info.how}</Copy>
      <Heading>Score range / output</Heading>
      <View style={[styles.ranges, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        {info.ranges.map((line, index) => <RangeRow key={line} line={line} first={index === 0} />)}
      </View>
      <Heading>When to use</Heading>
      <Copy>{info.when}</Copy>
      {info.cautions ? (
        <>
          <Heading>Cautions</Heading>
          <Copy>{info.cautions}</Copy>
        </>
      ) : null}
    </View>
  );
}

function RangeRow({ line, first }: { line: string; first: boolean }) {
  const { colors } = useTheme();
  const { score, dx, note } = splitRange(line);
  return (
    <View style={[styles.range, { borderTopColor: colors.line, borderTopWidth: first ? 0 : 1 }]}>
      {score ? <AppText style={[styles.rangeText, styles.score]} tone="soft">{score}</AppText> : null}
      <AppText style={[styles.rangeText, styles.note]} tone={score ? "copy" : "soft"}>{dx + note}</AppText>
    </View>
  );
}

function Copy({ children }: { children: string }) {
  return <AppText style={styles.copy} tone="copy">{children}</AppText>;
}

function Heading({ children }: { children: string }) {
  return <AppText accessibilityRole="header" style={styles.heading} tone="muted">{children}</AppText>;
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: radius.xl, paddingVertical: 16, paddingHorizontal: 18 },
  roomy: { paddingVertical: 18, paddingHorizontal: 20 },
  copy: textStyle("regular", 12.5, 1.55),
  heading: { ...textStyle("semibold", 11, 1.55, 0.04), marginTop: 14, marginBottom: 4, textTransform: "uppercase" },
  ranges: { borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  range: { flexDirection: "row", alignItems: "baseline", columnGap: 14, paddingVertical: 7, paddingHorizontal: 10 },
  rangeText: { ...textStyle("regular", 12.5, 1.45), fontVariant: ["tabular-nums"] },
  score: { width: "42%" },
  note: { flex: 1 }
});
