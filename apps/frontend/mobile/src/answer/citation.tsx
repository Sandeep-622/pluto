import { useRef, useState, type RefObject } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import type { Source } from "@pluto/shared/contract";
import { safeUrl } from "@pluto/shared/contract";
import { radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon, Popover, type ViewRef } from "@/ui";
import { openSource } from "./open-source";

export function Citation({ source, inline = false }: { source: Source; inline?: boolean }) {
  const { colors } = useTheme();
  const trigger = useRef<ViewRef>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        ref={trigger}
        accessibilityRole="button"
        accessibilityLabel={`Reference ${source.id}: ${source.title}`}
        accessibilityState={{ expanded: open }}
        testID={`citation-${source.id}`}
        hitSlop={12}
        onPress={() => setOpen(true)}
        style={inline ? styles.inline : undefined}
      >
        <View style={[styles.chip, open ? { backgroundColor: colors.accentSolid, borderColor: colors.accentSolid } : { backgroundColor: colors.surfaceActive, borderColor: colors.chipActiveBorder }]}>
          <AppText style={[styles.id, { color: open ? colors.onAccent : colors.accentText }]} maxFontSizeMultiplier={1.2}>{source.id}</AppText>
        </View>
      </Pressable>
      <CitationPopup source={source} open={open} anchor={trigger} onClose={() => setOpen(false)} />
    </>
  );
}

type CitationPopupProps = { source: Source; open: boolean; anchor: RefObject<ViewRef | null>; onClose: () => void };

export function CitationPopup({ source, open, anchor, onClose }: CitationPopupProps) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const web = source.kind === "web";
  const url = web ? safeUrl(source.url) : undefined;
  return (
    <Popover open={open} anchor={anchor} onClose={onClose} width={Math.min(340, width - 24)} rounded accessibilityLabel={`Reference ${source.id}`}>
      <ScrollView style={styles.popup} contentContainerStyle={styles.popupContent} showsVerticalScrollIndicator={false}>
        <View style={styles.label}>
          <Icon name={web ? "globe" : "book"} size={15} color={colors.accentText} />
          <AppText style={[styles.eyebrow, { color: colors.accentText }]}>{web ? "WEBSITE" : "BOOK"} · {source.id}</AppText>
        </View>
        <AppText style={styles.title}>{source.title.replace(/\.pdf$/i, "")}</AppText>
        {source.kind === "books" && source.physicalPage ? <AppText variant="caption" tone="muted" style={styles.page}>Physical PDF page {source.physicalPage}</AppText> : null}
        {source.kind === "books" && source.excerpt ? (
          <>
            <AppText style={[styles.eyebrow, styles.excerptLabel, { color: colors.accentText }]}>RETRIEVED PASSAGE</AppText>
            <AppText selectable tone="copy" style={styles.excerpt}>{source.excerpt}</AppText>
          </>
        ) : (
          <AppText tone="copy" style={styles.excerpt}>Source excerpt not available for this reference.</AppText>
        )}
        {url ? (
          <Pressable accessibilityRole="link" testID="open-source" hitSlop={12} onPress={() => { onClose(); openSource(url); }} style={styles.link}>
            <AppText style={[styles.linkText, { color: colors.accentText }]}>Open source</AppText>
            <Icon name="link" size={13} color={colors.accentText} />
          </Pressable>
        ) : null}
      </ScrollView>
    </Popover>
  );
}

const styles = StyleSheet.create({
  // Centres the chip on its line. Android stands a view inside text on the baseline, iPhone on the bottom of the line.
  inline: { height: 14, justifyContent: "center", paddingHorizontal: 2, transform: [{ translateY: Platform.OS === "ios" ? -1.5 : 3 }] },
  chip: { height: 18, justifyContent: "center", borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 7 },
  id: textStyle("bold", 10, 1.4),
  popup: { maxHeight: 290 },
  popupContent: { padding: 11 },
  label: { flexDirection: "row", alignItems: "center", gap: 6 },
  eyebrow: textStyle("mono", 10, 1.5, 0.06),
  title: { ...textStyle("semibold", 13, 1.45), marginTop: 9 },
  page: { marginTop: 5 },
  excerptLabel: { marginTop: 14 },
  excerpt: { ...textStyle("regular", 12, 1.6), marginTop: 6 },
  link: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 5, marginTop: 12 },
  linkText: textStyle("semibold", 12, 1.5)
});
