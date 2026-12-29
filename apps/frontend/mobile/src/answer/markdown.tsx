import { memo, useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View, type TextStyle } from "react-native";
import type { Token, Tokens } from "marked";
import { safeUrl } from "@pluto/shared/contract";
import { fonts, radius, textStyle, useTheme, type ThemeColors } from "@/theme";
import { AppText } from "@/ui";
import { useAnswerSources } from "./answer-context";
import { columnWidths, contentBlocks, gapBetween, parseAnswer, plainText, splitCitations } from "./blocks";
import { Citation } from "./citation";
import { CitedText } from "./cited-text";
import { openSource } from "./open-source";

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const [parsed, setParsed] = useState(() => parseAnswer(text));
  const current = parseAnswer(text, parsed);
  if (current !== parsed) setParsed(current);
  return <Blocks tokens={contentBlocks(current)} />;
});

function Blocks({ tokens }: { tokens: Token[] }) {
  return tokens.map((token, index) => <Block key={index} token={token} gap={gapBetween(tokens[index - 1], token)} />);
}

type BlockProps = { token: Token; gap: number };

// A finished block has the same source text on every update, so it is not drawn again while the answer grows.
const Block = memo(
  function Block({ token, gap }: BlockProps) {
    return <View style={{ marginTop: gap }}><BlockContent token={token} /></View>;
  },
  (before, after) => before.token.raw === after.token.raw && before.token.type === after.token.type && before.gap === after.gap
);

function BlockContent({ token }: { token: Token }) {
  const { colors } = useTheme();
  switch (token.type) {
    case "heading":
      return (
        <CitedText raw={token.raw} accessibilityRole="header" style={headingStyles[Math.min(token.depth, 4) - 1]}>
          <Inline tokens={token.tokens} bold />
        </CitedText>
      );
    case "list":
      return <List list={token as Tokens.List} />;
    case "blockquote":
      return <View style={[styles.quote, { borderLeftColor: colors.chipActiveBorder }]}><Blocks tokens={(token.tokens ?? []).filter((item) => item.type !== "space")} /></View>;
    case "code":
      return (
        <View style={[styles.codeBlock, { backgroundColor: colors.surfacePill }]}>
          <AppText selectable style={styles.code}>{token.text}</AppText>
        </View>
      );
    case "table":
      return <Table table={token as Tokens.Table} />;
    case "hr":
      return <View style={{ height: 1, backgroundColor: colors.line }} />;
    default:
      return (
        <CitedText raw={token.raw} tone="soft" style={styles.prose}>
          {"tokens" in token && token.tokens ? <Inline tokens={token.tokens} /> : plainText("text" in token ? String(token.text) : token.raw)}
        </CitedText>
      );
  }
}

function List({ list }: { list: Tokens.List }) {
  const start = Number(list.start) || 1;
  return list.items.map((item, index) => (
    <View key={index} style={[styles.item, index > 0 && styles.nextItem]}>
      {list.ordered ? <AppText tone="soft" style={[styles.prose, styles.marker]}>{`${start + index}.`}</AppText> : <Bullet />}
      <View style={styles.itemBody}>
        {item.tokens.filter((token) => token.type !== "space").map((token, position) => (
          <View key={position} style={position > 0 && styles.nextItem}><BlockContent token={token} /></View>
        ))}
      </View>
    </View>
  ));
}

function Bullet() {
  const { colors } = useTheme();
  return <View style={styles.bullet}><View style={[styles.disc, { backgroundColor: colors.inkSoft }]} /></View>;
}

function Table({ table }: { table: Tokens.Table }) {
  const { colors } = useTheme();
  const widths = columnWidths(table);
  const row = (cells: Tokens.TableCell[], key: string, head: boolean) => (
    <View key={key} style={[styles.row, { borderTopColor: colors.line }, head ? { borderTopWidth: 0, backgroundColor: colors.surfaceMuted } : null]}>
      {cells.map((cell, column) => (
        <View key={column} style={[styles.cell, { width: widths[column], flexGrow: widths[column] }, column > 0 && { borderLeftWidth: 1, borderLeftColor: colors.line }]}>
          <CitedText raw={cell.text} tone={head ? "default" : "soft"} style={[styles.cellText, head && styles.headText, { textAlign: cell.align ?? "left" }]}>
            <Inline tokens={cell.tokens} bold={head} />
          </CitedText>
        </View>
      ))}
    </View>
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.tableContent} style={[styles.table, { borderColor: colors.line }]} testID="answer-table">
      <View style={styles.tableBody}>
        {row(table.header, "head", true)}
        {table.rows.map((cells, index) => row(cells, String(index), false))}
      </View>
    </ScrollView>
  );
}

type InlineProps = { tokens?: Token[]; bold?: boolean; italic?: boolean };

function Inline({ tokens = [], bold = false, italic = false }: InlineProps): ReactNode {
  const { colors } = useTheme();
  return tokens.map((token, index) => <InlineToken key={index} token={token} bold={bold} italic={italic} colors={colors} />);
}

function InlineToken({ token, bold = false, italic = false, colors }: { token: Token; bold?: boolean; italic?: boolean; colors: ThemeColors }): ReactNode {
  const { links } = useAnswerSources();
  switch (token.type) {
    case "strong":
      return <Text style={emphasis(true, italic, colors)}><Inline tokens={token.tokens} bold italic={italic} /></Text>;
    case "em":
      return <Text style={emphasis(bold, true, colors)}><Inline tokens={token.tokens} bold={bold} italic /></Text>;
    case "codespan":
      return <Text style={[styles.code, { color: colors.ink, backgroundColor: colors.surfacePill }]}>{plainText(token.text)}</Text>;
    case "link": {
      const url = safeUrl(plainText(token.href));
      const label = <Inline tokens={token.tokens} bold={bold} italic={italic} />;
      if (!url || !links.has(url)) return label;
      return <Text accessibilityRole="link" onPress={() => openSource(url)} style={{ color: colors.accentText, textDecorationLine: "underline" }}>{label}</Text>;
    }
    case "image":
      return null;
    case "br":
      return "\n";
    case "text":
      if (token.tokens) return <Inline tokens={token.tokens} bold={bold} italic={italic} />;
      return <PlainText text={plainText(token.raw)} />;
    case "escape":
      return token.text;
    default:
      return token.raw;
  }
}

function PlainText({ text }: { text: string }): ReactNode {
  const { byId } = useAnswerSources();
  return splitCitations(text).map((part, index) => {
    if (part.type === "text") return part.text;
    const source = byId.get(part.id);
    return source ? <Citation key={index} source={source} inline /> : `[${part.id}]`;
  });
}

function emphasis(bold: boolean, italic: boolean, colors: ThemeColors): TextStyle {
  if (bold) return { fontFamily: italic ? fonts.semiboldItalic : fonts.semibold, color: colors.ink };
  return { fontFamily: fonts.italic };
}

const headingStyles = [textStyle("semibold", 17, 1.45), textStyle("semibold", 17, 1.45), textStyle("semibold", 15, 1.45), textStyle("semibold", 13, 1.45)];

const styles = StyleSheet.create({
  prose: textStyle("regular", 12, 1.85),
  quote: { borderLeftWidth: 2, paddingLeft: 16 },
  code: textStyle("mono", 12, 1.6),
  codeBlock: { borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8 },
  item: { flexDirection: "row" },
  nextItem: { marginTop: 6 },
  marker: { minWidth: 22, paddingRight: 4, textAlign: "right" },
  bullet: { width: 22, height: 22, alignItems: "center", justifyContent: "center", paddingRight: 3 },
  disc: { width: 5, height: 5, borderRadius: 2.5 },
  itemBody: { flex: 1 },
  table: { borderWidth: 1, borderRadius: radius.md },
  tableContent: { minWidth: "100%" },
  tableBody: { flexGrow: 1 },
  row: { flexDirection: "row", borderTopWidth: 1 },
  cell: { paddingHorizontal: 10, paddingVertical: 7 },
  cellText: textStyle("regular", 12, 1.6),
  headText: { fontFamily: fonts.semibold }
});
