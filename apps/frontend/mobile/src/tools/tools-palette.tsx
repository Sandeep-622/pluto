import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Specialty, Tool, ToolKind } from "@pluto/shared/calculators/types";
import { userStore } from "@/storage/local-store";
import { fonts, radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon, KeyboardFrame, Overlay, Spinner, useBackHandler, type InputRef } from "@/ui";
import { CalculatorView } from "./calculator-view";
import { useCatalog } from "./catalog";
import type { Catalog } from "./catalog-index";
import { HighlightedText } from "./highlighted-text";
import { parseRecentTools, pushRecentTool, recentToolsKey } from "./recent-tools";

export type ToolsPaletteProps = {
  open: boolean;
  onClose: () => void;
  // Adds a result to the question box. The palette closes itself afterwards.
  onInsert?: (text: string) => void;
};

type Tab = "all" | ToolKind;
type Page = { step: "home" } | { step: "department"; specialty: Specialty } | { step: "tool"; id: string };
type Row =
  | { type: "heading"; key: string; title: string }
  | { type: "tool"; key: string; id: string; label: string; meta: string }
  | { type: "department"; key: string; specialty: Specialty; meta: string };

const tabs: { id: Tab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "calculator", label: "Calculators" },
  { id: "score", label: "Scores & criteria" }
];
const kindLabel: Record<ToolKind, string> = { calculator: "Calculator", score: "Score" };
const home: Page = { step: "home" };
const maxResults = 60;
const maxDepartmentMatches = 3;

// The full-screen Tools search opened from the drawer. Calculators open inside it.
export function ToolsPalette({ open, onClose, onInsert }: ToolsPaletteProps) {
  return open ? (
    <Overlay onClose={onClose}>
      <Palette onClose={onClose} onInsert={onInsert} />
    </Overlay>
  ) : null;
}

function toolRow(tool: Tool, section: string, withDepartment: boolean): Row {
  const kind = kindLabel[tool.kind];
  return { type: "tool", key: `${section}-${tool.id}`, id: tool.id, label: tool.name, meta: withDepartment ? `${tool.specialty} · ${kind}` : kind };
}

function sectionOf(title: string, rows: Row[]): Row[] {
  return rows.length ? [{ type: "heading", key: `heading-${title}`, title }, ...rows] : [];
}

function rowsFor(catalog: Catalog, page: Page, tab: Tab, query: string, recent: string[]): Row[] {
  if (page.step === "tool") return [];
  const kind = tab === "all" ? undefined : tab;
  const specialty = page.step === "department" ? page.specialty : undefined;
  const departments = (list: ReturnType<Catalog["departments"]>) =>
    list.map((department): Row => ({ type: "department", key: department.id, specialty: department.name, meta: String(department.count) }));

  if (query.trim()) {
    const results = catalog.search(query, { kind, specialty }).slice(0, maxResults).map((tool) => toolRow(tool, "result", !specialty));
    const matching = specialty || query.trim().length < 3 ? [] : catalog.searchDepartments(query, kind).slice(0, maxDepartmentMatches);
    // Departments come last, so the first row and the search key open the same tool as on the web.
    return [...sectionOf("Results", results), ...sectionOf("Departments", departments(matching))];
  }
  if (specialty) return sectionOf(specialty, catalog.list({ kind, specialty }).map((tool) => toolRow(tool, "list", false)));
  const recents = recent.flatMap((id) => catalog.find(id) ?? []).filter((tool) => !kind || tool.kind === kind);
  const byName = catalog.departments(kind).sort((a, b) => (a.name < b.name ? -1 : 1));
  return [...sectionOf("Recents", recents.map((tool) => toolRow(tool, "recent", true))), ...sectionOf("Departments", departments(byName))];
}

function Palette({ onClose, onInsert }: Omit<ToolsPaletteProps, "open">) {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const catalog = useCatalog();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [page, setPage] = useState<Page>(home);
  const [history, setHistory] = useState<Page[]>([]);
  const [recent, setRecent] = useState(() => parseRecentTools(userStore.get(recentToolsKey)));
  const input = useRef<InputRef>(null);
  const list = useRef<FlatList<Row>>(null);

  // The list follows a moment behind the typed text, so a slow phone never holds up the keyboard.
  const searched = useDeferredValue(query);
  const rows = useMemo(() => (catalog ? rowsFor(catalog, page, tab, searched, recent) : []), [catalog, page, tab, searched, recent]);
  const tool = page.step === "tool" ? catalog?.find(page.id) : undefined;

  const go = useCallback((next: Page) => {
    setHistory((pages) => [...pages, page]);
    setPage(next);
    setQuery("");
  }, [page]);

  function back() {
    setPage(history.at(-1) ?? home);
    setHistory((pages) => pages.slice(0, -1));
    setQuery("");
  }

  const run = useCallback((row: Row) => {
    if (row.type === "department") go({ step: "department", specialty: row.specialty });
    if (row.type !== "tool") return;
    const next = pushRecentTool(recent, row.id);
    setRecent(next);
    userStore.set(recentToolsKey, JSON.stringify(next));
    go({ step: "tool", id: row.id });
  }, [go, recent]);

  useBackHandler(back, page.step !== "home");

  useEffect(() => {
    if (page.step !== "tool") input.current?.focus();
  }, [page]);

  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [page, tab, searched]);

  const firstRow = rows.find((row) => row.type !== "heading");

  return (
    <View testID="tools-palette" accessibilityLabel="Tools" style={[styles.screen, { backgroundColor: colors.surface, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={[styles.search, { borderBottomColor: colors.line }]}>
        {page.step === "home" ? <View style={styles.headButton} /> : <HeadButton icon="chevron" label="Back" onPress={back} testID="tools-back" />}
        {tool ? <View style={styles.grow} /> : (
          <TextInput
            ref={input}
            testID="tools-search"
            accessibilityLabel="Search tools"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => firstRow && run(firstRow)}
            submitBehavior="submit"
            placeholder={page.step === "department" ? `Search in ${page.specialty}` : "Search"}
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
        )}
        <HeadButton icon="close" label="Close" onPress={onClose} testID="tools-close" />
      </View>
      {tool ? null : (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="tablist" contentContainerStyle={styles.tabs}>
            {tabs.map(({ id, label }) => (
              <Pressable
                key={id}
                testID={`tools-tab-${id}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === id }}
                hitSlop={{ top: 5, bottom: 5 }}
                onPress={() => setTab(id)}
                style={[styles.tab, tab === id && { backgroundColor: colors.surfaceSelect }]}
              >
                <AppText style={[styles.tabText, { color: tab === id ? colors.ink : colors.inkSoft }]}>{label}</AppText>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {tool ? (
        <KeyboardAwareScrollView
          key={tool.id}
          bottomOffset={24}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={[styles.tool, { paddingBottom: insets.bottom + 24 }]}
        >
          <CalculatorView
            tool={tool}
            size="page"
            onInsert={onInsert ? (text) => {
              onInsert(text);
              onClose();
            } : undefined}
          />
        </KeyboardAwareScrollView>
      ) : (
        <KeyboardFrame>
          {catalog ? (
            <FlatList
              ref={list}
              testID="tools-list"
              data={rows}
              keyExtractor={(row) => row.key}
              renderItem={({ item }) => <PaletteRow row={item} query={searched} active={item === firstRow} onPress={run} />}
              initialNumToRender={16}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={styles.list}
              ListEmptyComponent={<AppText style={styles.empty} tone="faint">{`No tools match “${searched}”.`}</AppText>}
            />
          ) : <View style={styles.loading}><Spinner label="Loading tools" /></View>}
        </KeyboardFrame>
      )}
    </View>
  );
}

type PaletteRowProps = { row: Row; query: string; active: boolean; onPress: (row: Row) => void };

const PaletteRow = memo(function PaletteRow({ row, query, active, onPress }: PaletteRowProps) {
  const { colors } = useTheme();
  if (row.type === "heading") return <AppText accessibilityRole="header" style={styles.heading} tone="faint">{row.title}</AppText>;
  const label = row.type === "tool" ? row.label : row.specialty;
  return (
    <Pressable
      testID={row.type === "tool" ? `tools-row-${row.id}` : `tools-department-${row.key}`}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${row.meta}`}
      onPress={() => onPress(row)}
      style={({ pressed }) => [styles.row, (active || pressed) && { backgroundColor: colors.surfaceSelect }]}
    >
      <Icon name={row.type === "tool" ? "calculator" : "tools"} size={15} color={colors.muted} />
      <HighlightedText text={label} query={query} numberOfLines={1} style={styles.rowLabel} />
      <AppText numberOfLines={1} style={styles.rowMeta} tone="faint">{row.meta}</AppText>
    </Pressable>
  );
});

function HeadButton({ icon, label, onPress, testID }: { icon: "chevron" | "close"; label: string; onPress: () => void; testID: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.headButton, icon === "chevron" && styles.flipped, pressed && { backgroundColor: colors.surfaceHover }]}
    >
      <Icon name={icon} size={icon === "chevron" ? 13 : 16} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  grow: { flex: 1 },
  search: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, paddingLeft: 16, paddingRight: 18 },
  headButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: radius.md },
  flipped: { transform: [{ rotate: "180deg" }] },
  input: { flex: 1, minHeight: 44, paddingVertical: 0, paddingHorizontal: 0, fontFamily: fonts.regular, fontSize: 16, includeFontPadding: false },
  tabs: { gap: 4, paddingTop: 10, paddingHorizontal: 16, paddingBottom: 4 },
  tab: { borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 7 },
  tabText: textStyle("regular", 14, 1.5),
  list: { paddingTop: 8, paddingHorizontal: 12, paddingBottom: 14 },
  heading: { ...textStyle("medium", 12, 1.5), marginTop: 12, marginBottom: 6, marginHorizontal: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 10 },
  rowLabel: { flex: 1, ...textStyle("regular", 14, 1.5) },
  rowMeta: { maxWidth: "40%", ...textStyle("regular", 12, 1.5) },
  empty: { ...textStyle("regular", 13, 1.5), marginVertical: 18, marginHorizontal: 8 },
  loading: { flex: 1, alignItems: "center", paddingTop: 48 },
  tool: { paddingTop: 20, paddingHorizontal: 18 }
});
