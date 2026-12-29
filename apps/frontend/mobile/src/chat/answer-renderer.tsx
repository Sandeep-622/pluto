import type { ReactNode } from "react";
import { Text, type TextStyle, type ViewStyle } from "react-native";
import { MarkedTokenizer, Renderer } from "react-native-marked";
import type { Source } from "@pluto/shared/contract";
import type { Theme } from "@/theme";
import { citationIdFromHref, unmarkCitations } from "./citations";
import { openWebSource } from "./open-source";

// Matches the web's CommonMark-only output: strikethrough, tables and bare-URL autolinks stay plain text.
// Inline HTML is already shown as text by the renderer, so it is never interpreted.
export class CommonMarkTokenizer extends MarkedTokenizer {
  del(): undefined {
    return undefined;
  }

  table(): undefined {
    return undefined;
  }

  url(): undefined {
    return undefined;
  }
}

type AnswerRendererOptions = {
  sources: Source[];
  theme: Theme;
  onCitation: (source: Source) => void;
};

// Renders one section's markdown. Citations become chips only for sources in this section; web links open only for
// https web sources in this section; images are dropped.
export class AnswerRenderer extends Renderer {
  private readonly sourcesById: Map<string, Source>;
  private readonly webUrls: Set<string>;
  private readonly theme: Theme;
  private readonly onCitation: (source: Source) => void;

  constructor({ sources, theme, onCitation }: AnswerRendererOptions) {
    super({ selectable: true });
    this.sourcesById = new Map(sources.map((source) => [source.id, source]));
    this.webUrls = new Set(sources.flatMap((source) => (source.kind === "web" ? [source.url] : [])));
    this.theme = theme;
    this.onCitation = onCitation;
  }

  link(children: string | ReactNode[], href: string, styles?: TextStyle): ReactNode {
    const citationId = citationIdFromHref(href);
    if (citationId) return this.citationNode(citationId);
    if (href.startsWith("https://") && this.webUrls.has(href)) {
      return (
        <Text
          key={this.getKey()}
          selectable
          accessibilityRole="link"
          accessibilityLabel="Open web source"
          accessibilityHint="Opens the source in your browser"
          onPress={() => openWebSource(href)}
          style={styles}
        >
          {children}
        </Text>
      );
    }
    return <Text key={this.getKey()} selectable style={styles}>{children}</Text>;
  }

  image(): ReactNode {
    return null;
  }

  linkImage(): ReactNode {
    return null;
  }

  codespan(text: string, styles?: TextStyle): ReactNode {
    return <Text key={this.getKey()} selectable style={styles}>{unmarkCitations(text)}</Text>;
  }

  code(text: string, language?: string, containerStyle?: ViewStyle, textStyle?: TextStyle): ReactNode {
    return super.code(unmarkCitations(text), language, containerStyle, textStyle);
  }

  private citationNode(id: string): ReactNode {
    const source = this.sourcesById.get(id);
    if (!source) return <Text key={this.getKey()} selectable>{`[${id}]`}</Text>;
    return (
      <Text
        key={this.getKey()}
        accessibilityRole="button"
        accessibilityLabel={`Source ${id}: ${source.title}`}
        accessibilityHint="Shows source details"
        onPress={() => this.onCitation(source)}
        style={{ color: this.theme.colors.accentText, backgroundColor: this.theme.colors.surface, fontWeight: "700" }}
      >
        {`\u00A0${id}\u00A0`}
      </Text>
    );
  }
}
