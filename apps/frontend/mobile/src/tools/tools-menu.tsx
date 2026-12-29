import { memo, useDeferredValue, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Specialty, Tool, ToolKind } from "@pluto/shared/calculators/types";
import { fonts, radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon, Overlay, Spinner, useBackHandler } from "@/ui";
import { useCatalog } from "./catalog";
import type { Catalog } from "./catalog-index";
import { HighlightedText } from "./highlighted-text";

export type ToolsMenuProps = {
  open: boolean;
  onClose: () => void;
  // A picked tool opens as a card in the chat. The menu closes itself first.
  onOpenTool: (toolId: string, toolName: string) => void;
};

type Level = { step: "root" } | { step: "kind"; kind: ToolKind } | { step: "list"; kind: ToolKind; specialty: Specialty };
type Row = { key: string; label: string; detail: string; next: Level | { step: "tool"; id: string } };

const kindTitle: Record<ToolKind, string> = { calculator: "Calculators", score: "Scores & criteria" };
const kindLabel: Record<ToolKind, string> = { calculator: "Calculator", score: "Score" };
const kinds: ToolKind[] = ["calculator", "score"];
const bottomGap = 150;

// The composer's Tools panel: Calculators or Scores, then department, then tool, with search at every level.
export function ToolsMenu({ open, onClose, onOpenTool }: ToolsMenuProps) {
  return open ? (
    <Overlay onClose={onClose}>
      <Panel onClose={onClose} onOpenTool={onOpenTool} />
    </Overlay>
  ) : null;
}

function rowsFor(catalog: Catalog, level: Level, query: string): Row[] {
  const kind = level.step === "root" ? undefined : level.kind;
  const specialty = level.step === "list" ? level.specialty : undefined;
  const toolRow = (tool: Tool, detail: string): Row => ({ key: tool.id, label: tool.name, detail, next: { step: "tool", id: tool.id } });
  if (query.trim()) return catalog.search(query, { kind, specialty }).map((tool) => toolRow(tool, `${tool.specialty} · ${kindLabel[tool.kind]}`));
  if (level.step === "root") return kinds.map((each) => ({ key: each, label: kindTitle[each], detail: String(catalog.count({ kind: each })), next: { step: "kind", kind: each } }));
  if (level.step === "kind") {
    return catalog.departments(level.kind).map(({ id, name, count }) => ({ key: id, label: name, detail: String(count), next: { step: "list", kind: level.kind, specialty: name } }));
  }
  return catalog.list({ kind, specialty }).map((tool) => toolRow(tool, tool.purpose));
}

function Panel({ onClose, onOpenTool }: Omit<ToolsMenuProps, "open">) {
  const { colors, scheme, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  const catalog = useCatalog();
  const [level, setLevel] = useState<Level>({ step: "root" });
  const [query, setQuery] = useState("");
  const searched = useDeferredValue(query);
  const rows = useMemo(() => (catalog ? rowsFor(catalog, level, searched) : []), [catalog, level, searched]);
  const top = insets.top + 12;
  const place = useAnimatedStyle(() => {
    const bottom = Math.max(bottomGap, 12 - keyboard.value);
    return { bottom, maxHeight: Math.min(460, screenHeight * 0.6, screenHeight - bottom - top) };
  }, [screenHeight, top]);

  function go(next: Level) {
    setLevel(next);
    setQuery("");
  }
  const back = () => go(level.step === "list" ? { step: "kind", kind: level.kind } : { step: "root" });
  useBackHandler(back, level.step !== "root");

  function run({ next, label }: Row) {
    if (next.step !== "tool") return go(next);
    onClose();
    onOpenTool(next.id, label);
  }

  return (
    <View style={styles.layer}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose} />
      <Animated.View testID="tools-menu" accessibilityLabel="Tools" style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.line, boxShadow: shadows.card }, place]}>
        {level.step === "root" ? null : (
          <Pressable testID="tools-menu-back" accessibilityRole="button" hitSlop={8} onPress={back} style={styles.crumb}>
            <View style={styles.flipped}><Icon name="chevron" size={12} color={colors.accentText} /></View>
            <AppText style={styles.crumbText} tone="accent">{kindTitle[level.kind] + (level.step === "list" ? ` / ${level.specialty}` : "")}</AppText>
          </Pressable>
        )}
        <SearchBox value={query} onChange={setQuery} scheme={scheme} />
        {catalog ? (
          <FlatList
            key={JSON.stringify(level)}
            style={styles.list}
            data={rows}
            keyExtractor={(row) => row.key}
            renderItem={({ item }) => <MenuRow row={item} query={searched} onPress={run} />}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<AppText style={styles.empty} tone="faint">{`No tools match “${searched}”.`}</AppText>}
          />
        ) : <View style={styles.loading}><Spinner label="Loading tools" /></View>}
      </Animated.View>
    </View>
  );
}

function SearchBox({ value, onChange, scheme }: { value: string; onChange: (value: string) => void; scheme: "light" | "dark" }) {
  const { colors, shadows } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.search, { backgroundColor: colors.surface, borderColor: focused ? colors.chipActiveBorder : colors.lineStrong, boxShadow: focused ? shadows.focus : undefined }]}>
      <Icon name="search" size={13} color={colors.muted} />
      <TextInput
        testID="tools-menu-search"
        accessibilityLabel="Search tools"
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoFocus
        placeholder="e.g. fluids"
        placeholderTextColor={colors.placeholder}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        keyboardAppearance={scheme}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        maxFontSizeMultiplier={1.4}
        style={[styles.input, { color: colors.ink }]}
      />
    </View>
  );
}

const MenuRow = memo(function MenuRow({ row, query, onPress }: { row: Row; query: string; onPress: (row: Row) => void }) {
  const { colors } = useTheme();
  const opensTool = row.next.step === "tool";
  return (
    <Pressable
      testID={`tools-menu-row-${row.key}`}
      accessibilityRole="button"
      accessibilityLabel={`${row.label}, ${row.detail}`}
      onPress={() => onPress(row)}
      style={({ pressed }) => [styles.row, !opensTool && styles.navRow, pressed && { backgroundColor: colors.surfaceHover }]}
    >
      <HighlightedText text={row.label} query={query} tone="soft" style={[styles.rowLabel, !opensTool && styles.grow]} />
      <AppText style={styles.rowDetail} tone="faint">{row.detail}</AppText>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  layer: { flex: 1 },
  grow: { flex: 1 },
  panel: { position: "absolute", left: 12, right: 12, borderWidth: 1, borderRadius: radius.xl, padding: 8 },
  crumb: { flexDirection: "row", alignItems: "center", gap: 4, paddingTop: 4, paddingRight: 6, paddingBottom: 8, paddingLeft: 2 },
  crumbText: { flexShrink: 1, ...textStyle("regular", 11, 1.5) },
  flipped: { transform: [{ rotate: "180deg" }] },
  search: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 9, marginTop: 8, marginHorizontal: 2, marginBottom: 10, paddingHorizontal: 11 },
  input: { flex: 1, minHeight: 36, paddingVertical: 0, paddingHorizontal: 0, fontFamily: fonts.regular, fontSize: 12, includeFontPadding: false },
  list: { flexGrow: 0, flexShrink: 1 },
  row: { gap: 2, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 9 },
  navRow: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 8 },
  rowLabel: textStyle("regular", 12, 1.5),
  rowDetail: textStyle("regular", 10, 1.5),
  empty: { ...textStyle("regular", 11, 1.5), marginVertical: 6, marginHorizontal: 8 },
  loading: { alignItems: "center", paddingVertical: 24 }
});
