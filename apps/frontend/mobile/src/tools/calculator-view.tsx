import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import type { Tone, Tool, ToolKind, ToolResult } from "@pluto/shared/calculators/types";
import { shortDetail, type ToolState } from "@pluto/shared/calculators/values";
import { radius, textStyle, useTheme, type ThemeColors } from "@/theme";
import { AppText } from "@/ui";
import { calculate, fieldsOf, insertTextOf, resultLineOf } from "./calculation";
import { ToolField } from "./tool-field";
import { ToolInfoPanel } from "./tool-info-panel";

export type CalculatorState = {
  // Set `state` to control the inputs from outside. Without it the card keeps its own, starting from `initialState`.
  state?: ToolState;
  initialState?: ToolState;
  // Runs on every change the person makes, with the finished result line or null.
  onStateChange?: (state: ToolState, result: string | null) => void;
  onInsert?: (text: string, state: ToolState) => void;
  // Runs when a number or date box gets the keyboard, so a list can scroll it into view.
  onFieldFocus?: () => void;
};

type CalculatorViewProps = CalculatorState & {
  tool: Tool;
  // "card" is the smaller layout used inside a chat.
  size: "card" | "page";
  // Sits level with the department name, for a close button.
  topBar?: ReactNode;
};

const kindLabel: Record<ToolKind, string> = { calculator: "Calculator", score: "Score" };
const noState: ToolState = {};

export function CalculatorView({ tool, size, topBar, state: controlled, initialState, onStateChange, onInsert, onFieldFocus }: CalculatorViewProps) {
  const { colors } = useTheme();
  const [own, setOwn] = useState<ToolState>(initialState ?? noState);
  const [resets, setResets] = useState(0);
  const state = controlled ?? own;
  const fields = fieldsOf(tool);
  const result = useMemo(() => calculate(tool, state), [tool, state]);
  const card = size === "card";

  // Two quick taps can arrive before the next render, so changes build on the latest inputs rather than the drawn ones.
  const latest = useRef({ tool, state, onStateChange });
  useEffect(() => {
    latest.current = { tool, state, onStateChange };
  });
  const apply = useCallback((next: ToolState) => {
    const { tool: current, onStateChange: report } = latest.current;
    latest.current.state = next;
    setOwn(next);
    report?.(next, resultLineOf(current, next));
  }, []);
  const setField = useCallback((key: string, value: string) => apply({ ...latest.current.state, [key]: value }), [apply]);

  function reset() {
    setResets((count) => count + 1);
    apply(noState);
  }

  return (
    <View style={{ gap: card ? 12 : 18 }}>
      {topBar}
      <View style={{ gap: card ? 14 : 24 }}>
        <View style={styles.main}>
          <View>
            <AppText style={styles.department} tone="muted">{tool.specialty}</AppText>
            <View style={styles.titleRow}>
              <AppText accessibilityRole="header" style={[styles.title, card ? styles.cardTitle : styles.pageTitle]}>{tool.name}</AppText>
              <KindChip kind={tool.kind} />
            </View>
            <AppText style={styles.purpose} tone="muted">{tool.purpose}</AppText>
          </View>
          {fields.length ? (
            <View key={resets} style={styles.fields}>
              {fields.map((field) => (
                <ToolField key={field.key} field={field} value={state[field.key] ?? ""} onChange={setField} onFocus={onFieldFocus} />
              ))}
            </View>
          ) : null}
          {tool.summary ? <Summary lines={tool.summary} /> : null}
          {tool.compute ? <ResultBox result={result} raised={!card} /> : null}
          {fields.length || onInsert ? (
            <View style={styles.actions}>
              {fields.length ? (
                <Pressable
                  testID="tool-reset"
                  accessibilityRole="button"
                  hitSlop={{ top: 4, bottom: 4 }}
                  onPress={reset}
                  style={({ pressed }) => [styles.action, { borderColor: colors.lineStrong }, pressed && { backgroundColor: colors.surfaceHover }]}
                >
                  <AppText style={styles.actionText} tone="copy">Reset</AppText>
                </Pressable>
              ) : null}
              {onInsert ? <InsertButton ready={Boolean(result || tool.summary)} hasResult={Boolean(result)} onPress={() => onInsert(insertTextOf(tool, state), state)} /> : null}
            </View>
          ) : null}
        </View>
        <ToolInfoPanel toolId={tool.id} toolName={tool.name} roomy={!card} />
      </View>
      {tool.reference ? <AppText style={styles.reference} tone="faint">{tool.reference}</AppText> : null}
    </View>
  );
}

function KindChip({ kind }: { kind: ToolKind }) {
  const { colors } = useTheme();
  const calculator = kind === "calculator";
  return (
    <View style={[styles.kind, { backgroundColor: calculator ? colors.surfaceActive : colors.surfacePill }]}>
      <AppText style={styles.kindText} tone={calculator ? "accent" : "copy"}>{kindLabel[kind]}</AppText>
    </View>
  );
}

function Summary({ lines }: { lines: string[] }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.summary, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}>
      {lines.map((line) => (
        <View key={line} style={styles.summaryLine}>
          <AppText style={styles.summaryText} tone="copy" accessible={false}>{"\u2022"}</AppText>
          <AppText style={[styles.summaryText, styles.grow]} tone="copy">{line}</AppText>
        </View>
      ))}
    </View>
  );
}

// The web hard-codes the first two in `.calc-result`.
function toneColor(tone: Tone, colors: ThemeColors): string {
  if (tone === "ok") return "#1f9d63";
  if (tone === "warn") return "#d98a1c";
  return tone === "danger" ? colors.dangerBorder : colors.accent;
}

function ResultBox({ result, raised }: { result: ToolResult | null; raised: boolean }) {
  const { colors, shadows } = useTheme();
  const detail = shortDetail(result?.detail);
  const spoken = result ? [result.value, detail].filter(Boolean).join(". ") : "";
  useAnnouncement(spoken);
  return (
    <View
      testID="tool-result"
      accessible
      accessibilityLiveRegion="polite"
      style={[
        styles.result,
        { backgroundColor: colors.surface, borderColor: colors.line },
        result && { borderLeftWidth: 4, borderLeftColor: toneColor(result.tone ?? "info", colors) },
        result && raised && { boxShadow: shadows.card }
      ]}
    >
      {result ? (
        <>
          <AppText style={styles.resultValue}>{result.value}</AppText>
          {detail ? <AppText style={styles.resultDetail} tone="copy">{detail}</AppText> : null}
        </>
      ) : (
        <AppText style={styles.resultEmpty} tone="faint">Need additional information to generate a result.</AppText>
      )}
    </View>
  );
}

// iOS has no live regions, so a new result is read out once typing pauses.
function useAnnouncement(message: string): void {
  const previous = useRef(message);
  useEffect(() => {
    if (Platform.OS !== "ios" || previous.current === message) return;
    previous.current = message;
    if (!message) return;
    const timer = setTimeout(() => AccessibilityInfo.announceForAccessibility(message), 900);
    return () => clearTimeout(timer);
  }, [message]);
}

function InsertButton({ ready, hasResult, onPress }: { ready: boolean; hasResult: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID="tool-insert"
      accessibilityRole="button"
      accessibilityState={{ disabled: !ready }}
      disabled={!ready}
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        { borderColor: "transparent", backgroundColor: !ready ? colors.buttonDisabledBg : pressed ? colors.accentDeep : colors.accentSolid, opacity: ready ? 1 : 0.48 }
      ]}
    >
      <AppText style={[styles.actionText, { color: ready ? colors.onAccent : colors.buttonDisabledFg }]}>{hasResult ? "Insert result" : "Ask about this"}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  main: { gap: 18 },
  department: { ...textStyle("semibold", 11, 1.5, 0.06), marginBottom: 6, textTransform: "uppercase" },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  title: { flexShrink: 1 },
  cardTitle: textStyle("semibold", 16, 1.3),
  pageTitle: textStyle("semibold", 20, 1.3),
  kind: { flexShrink: 0, marginTop: 4, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  kindText: textStyle("regular", 10, 1.5),
  purpose: { ...textStyle("regular", 13, 1.5), marginTop: 6 },
  fields: { gap: 14 },
  summary: { gap: 6, borderWidth: 1, borderRadius: radius.lg, paddingVertical: 14, paddingLeft: 18, paddingRight: 18 },
  summaryLine: { flexDirection: "row", gap: 8 },
  summaryText: textStyle("regular", 13, 1.55),
  result: { borderWidth: 1, borderRadius: radius.lg, paddingVertical: 16, paddingHorizontal: 18 },
  resultValue: textStyle("bold", 18, 1.5),
  resultDetail: { ...textStyle("regular", 13, 1.5), marginTop: 4 },
  resultEmpty: textStyle("regular", 13, 1.5),
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: -8 },
  action: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 8 },
  actionText: textStyle("regular", 12, 1.5),
  reference: textStyle("regular", 11, 1.5)
});
