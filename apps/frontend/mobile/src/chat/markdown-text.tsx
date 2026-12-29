import { Fragment, useMemo } from "react";
import { useColorScheme, View, type TextStyle } from "react-native";
import { useMarkdown, type MarkedStyles } from "react-native-marked";
import type { Source } from "@pluto/shared/contract";
import { spacing, useTheme, type Theme } from "@/theme";
import { AnswerRenderer, CommonMarkTokenizer } from "./answer-renderer";
import { markCitations } from "./citations";

const tokenizer = new CommonMarkTokenizer();

type MarkdownTextProps = {
  text: string;
  sources: Source[];
  onCitation: (source: Source) => void;
};

export function MarkdownText({ text, sources, onCitation }: MarkdownTextProps) {
  const theme = useTheme();
  const colorScheme = useColorScheme();
  const renderer = useMemo(() => new AnswerRenderer({ sources, theme, onCitation }), [sources, theme, onCitation]);
  const look = useMemo(() => ({ styles: answerMarkdownStyles(theme), colors: markdownColors(theme) }), [theme]);
  const elements = useMarkdown(markCitations(text), {
    colorScheme: colorScheme ?? undefined,
    renderer,
    tokenizer,
    styles: look.styles,
    theme: { colors: look.colors }
  });

  return (
    <View>
      {elements.map((element, index) => <Fragment key={index}>{element}</Fragment>)}
    </View>
  );
}

function markdownColors(theme: Theme) {
  return {
    background: theme.colors.paper,
    border: theme.colors.line,
    code: theme.colors.surface,
    link: theme.colors.accentText,
    text: theme.colors.ink
  };
}

// Headings stay close to body size so an answer reads as prose. Body text keeps the 16pt default.
function answerMarkdownStyles(theme: Theme): MarkedStyles {
  const heading: TextStyle = { color: theme.colors.ink, fontWeight: "600", fontSize: 18, lineHeight: 24, marginVertical: spacing.xs };
  return {
    paragraph: { paddingVertical: spacing.xs },
    h1: heading,
    h2: heading,
    h3: heading,
    h4: heading,
    h5: heading,
    h6: heading,
    link: { color: theme.colors.accentText, fontStyle: "normal", textDecorationLine: "underline" },
    codespan: { color: theme.colors.ink, backgroundColor: theme.colors.surface }
  };
}
