import { fonts } from "@/theme";
import { AppText, type AppTextProps } from "@/ui";
import { matchParts } from "./catalog-index";

type HighlightedTextProps = Omit<AppTextProps, "children"> & { text: string; query: string };

// Shows the typed words in bold wherever they appear in the label.
export function HighlightedText({ text, query, ...rest }: HighlightedTextProps) {
  const parts = matchParts(text, query);
  return (
    <AppText {...rest}>
      {parts.map((part, index) => (part.match ? <AppText key={index} style={[rest.style, { fontFamily: fonts.semibold }]}>{part.text}</AppText> : part.text))}
    </AppText>
  );
}
