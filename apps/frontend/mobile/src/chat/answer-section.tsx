import { ActivityIndicator, StyleSheet, View } from "react-native";
import type { AnswerSection as AnswerSectionState, SectionKind, Source } from "@pluto/shared/contract";
import { AppText } from "@/ui";
import { spacing, useTheme } from "@/theme";
import { MarkdownText } from "./markdown-text";

const sectionLabels: Partial<Record<SectionKind, string>> = {
  web: "Web findings",
  books: "From the books"
};

const sectionWaiting: Record<SectionKind, string> = {
  web: "Searching the web...",
  books: "Researching from your books...",
  combined: "Exploring my clinical insights..."
};

export function WaitingLine({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.waiting}>
      <ActivityIndicator color={theme.colors.textMuted} />
      <AppText tone="muted">{text}</AppText>
    </View>
  );
}

type AnswerSectionProps = {
  section: AnswerSectionState;
  onCitation: (source: Source) => void;
};

export function AnswerSection({ section, onCitation }: AnswerSectionProps) {
  const label = sectionLabels[section.kind];
  const waiting = section.status === "loading" && section.text.length === 0;
  return (
    <View style={styles.section}>
      {label && <AppText variant="label" tone="muted">{label}</AppText>}
      {waiting && <WaitingLine text={sectionWaiting[section.kind]} />}
      {section.notice && (
        <AppText tone={section.status === "error" ? "danger" : "muted"} accessibilityLiveRegion="polite">{section.notice}</AppText>
      )}
      {section.text.length > 0 && <MarkdownText text={section.text} sources={section.sources} onCitation={onCitation} />}
      {section.status === "stopped" && <AppText tone="muted">Response stopped. This section may be incomplete.</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs },
  waiting: { flexDirection: "row", alignItems: "center", gap: spacing.sm }
});
