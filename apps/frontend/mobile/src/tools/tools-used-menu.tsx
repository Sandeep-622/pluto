import { useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeInUp } from "react-native-reanimated";
import type { CalcItem } from "@pluto/shared/calculators/history";
import type { Tool } from "@pluto/shared/calculators/types";
import { radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon, IconButton, Overlay, type ViewRef } from "@/ui";
import { useOverlayHostRef } from "@/ui/overlay";
import { useCatalog } from "./catalog";

export type ToolsUsedMenuProps = {
  items: CalcItem[];
  // Scroll the chat to this card.
  onOpen: (item: CalcItem) => void;
};

type FinishedTool = { item: CalcItem; tool: Tool; result: string };

const appear = FadeInUp.duration(220).easing(Easing.bezier(0.2, 0.8, 0.2, 1)).withInitialValues({ transform: [{ translateY: -6 }] });

// A tab on the right edge of the chat, with the number of finished results. Hidden until there is one.
export function ToolsUsedMenu({ items, onOpen }: ToolsUsedMenuProps) {
  const { colors } = useTheme();
  const hostRef = useOverlayHostRef();
  const tab = useRef<ViewRef>(null);
  const [panelTop, setPanelTop] = useState<number | null>(null);
  const hasResults = items.some((item) => item.result);
  const catalog = useCatalog(hasResults);
  const finished = useMemo(
    () => items.flatMap((item): FinishedTool[] => {
      const tool = item.result ? catalog?.find(item.toolId) : undefined;
      return tool && item.result ? [{ item, tool, result: item.result.replace(`${tool.name}: `, "") }] : [];
    }),
    [catalog, items]
  );
  if (!finished.length) return null;

  const open = panelTop !== null;
  const close = () => setPanelTop(null);

  function show() {
    const host = hostRef.current;
    if (host) tab.current?.measureLayout(host, (_x, y, _width, height) => setPanelTop(y + height + 8));
  }

  return (
    <>
      <Pressable
        ref={tab}
        testID="tools-used"
        accessibilityRole="button"
        accessibilityLabel={`Tools used (${finished.length})`}
        accessibilityState={{ expanded: open }}
        hitSlop={{ left: 8, top: 4, bottom: 4 }}
        onPress={show}
        style={({ pressed }) => [styles.tab, { backgroundColor: pressed || open ? colors.surfaceHover : colors.surface }]}
      >
        <Icon name="calculator" size={16} color={open ? colors.ink : colors.inkSoft} />
        <View style={[styles.count, { backgroundColor: colors.surfaceActive }]}>
          <AppText style={styles.countText} tone="accent">{finished.length}</AppText>
        </View>
      </Pressable>
      {open ? (
        <Overlay onClose={close}>
          <UsedPanel
            top={panelTop}
            finished={finished}
            onClose={close}
            onPick={(item) => {
              close();
              onOpen(item);
            }}
          />
        </Overlay>
      ) : null}
    </>
  );
}

type UsedPanelProps = { top: number; finished: FinishedTool[]; onClose: () => void; onPick: (item: CalcItem) => void };

function UsedPanel({ top, finished, onClose, onPick }: UsedPanelProps) {
  const { colors } = useTheme();
  const screen = useWindowDimensions();
  return (
    <View style={styles.layer}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose} />
      <Animated.View
        entering={appear}
        testID="tools-used-panel"
        accessibilityLabel="Tools used in this conversation"
        style={[
          styles.panel,
          { top, width: Math.min(300, screen.width - 32), maxHeight: Math.min(screen.height * 0.6, 420), backgroundColor: colors.mist, borderColor: colors.line }
        ]}
      >
        <View style={[styles.head, { borderBottomColor: colors.line }]}>
          <AppText accessibilityRole="header" style={styles.headText} tone="faint">Tools used in this chat</AppText>
          <IconButton icon="close" label="Close tools used" size={32} iconSize={16} color={colors.copy} onPress={onClose} />
        </View>
        <ScrollView style={styles.list}>
          {finished.map(({ item, tool, result }) => (
            <Pressable
              key={item.id}
              testID={`tools-used-${item.id}`}
              accessibilityRole="button"
              onPress={() => onPick(item)}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePill }]}
            >
              <AppText style={styles.name}>{tool.name}</AppText>
              <AppText style={styles.result} tone="muted">{result}</AppText>
            </Pressable>
          ))}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { flex: 1 },
  tab: {
    position: "absolute",
    top: 10,
    right: 0,
    zIndex: 40,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderTopLeftRadius: radius.xl,
    borderBottomLeftRadius: radius.xl,
    paddingLeft: 12,
    paddingRight: 10,
    boxShadow: "-4px 4px 14px rgba(0, 0, 0, 0.18)"
  },
  count: { minWidth: 18, minHeight: 18, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, paddingHorizontal: 5 },
  countText: textStyle("semibold", 11, 1.3),
  panel: { position: "absolute", right: 8, borderWidth: 1, borderRadius: radius.card, paddingVertical: 18, paddingHorizontal: 14, boxShadow: "0 16px 40px rgba(0, 0, 0, 0.35)" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, marginBottom: 6, paddingTop: 4, paddingHorizontal: 8, paddingBottom: 14 },
  headText: { flexShrink: 1, ...textStyle("regular", 11, 1.5, 0.04), textTransform: "uppercase" },
  list: { flexGrow: 0, flexShrink: 1 },
  row: { gap: 3, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 8 },
  name: textStyle("medium", 13, 1.35),
  result: textStyle("regular", 12, 1.4)
});
