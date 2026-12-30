import { memo, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import type { AnswerSection, FeedbackReason, FeedbackValue, Source } from "@pluto/shared/contract";
import { boundedVisualSections } from "@pluto/shared/messages";
import { fonts, textStyle, useTheme } from "@/theme";
import { AppText, Icon, MedeulaMark } from "@/ui";
import { AnswerSourcesContext } from "./answer-context";
import { citedIds } from "./blocks";
import { BookImages } from "./book-images";
import { Citation } from "./citation";
import { Feedback } from "./feedback";
import { Markdown } from "./markdown";
import { PulsingStatus } from "./pulsing-status";
import { WebImages } from "./web-images";

export type AnswerProps = {
  sections: AnswerSection[];
  includeWeb: boolean;
  loading: boolean;
  feedback?: FeedbackValue;
  reason?: FeedbackReason;
  // Without a handler no feedback buttons are shown, as for document answers.
  onFeedback?: (value: FeedbackValue, reason?: FeedbackReason) => void;
};

// Medeula's answer. Direct chats, study groups and documents all use it.
export function Answer({ sections, includeWeb, loading, feedback, reason, onFeedback }: AnswerProps) {
  const visible = useMemo(() => boundedVisualSections(sections), [sections]);
  return (
    <View testID="answer">
      <AnswerByline includeWeb={includeWeb} />
      {sections.length === 0 && loading ? <PulsingStatus text="Finding supporting sources" /> : null}
      {visible.map((section, index) => <Section key={section.kind} section={section} includeWeb={includeWeb} divided={index > 0} />)}
      {!loading && sections.length > 0 && onFeedback ? <Feedback value={feedback} reason={reason} onChange={onFeedback} /> : null}
    </View>
  );
}

export function AnswerByline({ includeWeb }: { includeWeb: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.byline}>
      <MedeulaMark size={25} />
      <AppText style={styles.name}>Medeula</AppText>
      {includeWeb ? null : <AppText variant="mono" tone="muted" style={[styles.badge, { borderColor: colors.line, backgroundColor: colors.surfaceMuted }]}>Books</AppText>}
    </View>
  );
}

type SectionProps = { section: AnswerSection; includeWeb: boolean; divided: boolean };

const Section = memo(function Section({ section, includeWeb, divided }: SectionProps) {
  const { colors } = useTheme();
  const { kind, text, sources, status, notice } = section;
  const combined = kind === "combined";
  const context = useMemo(
    () => ({
      byId: new Map(sources.map((source): [string, Source] => [source.id, source])),
      links: new Set(sources.flatMap((source) => (source.kind === "web" ? [source.url] : [])))
    }),
    [sources]
  );
  const additional = useMemo(() => {
    const cited = citedIds(text);
    return sources.filter((source) => !cited.has(source.id) && !(source.kind === "web" && text.includes(source.url)));
  }, [sources, text]);
  const sectionNotice = notice ? <SectionNotice text={notice} failed={status === "error"} first={combined} /> : null;

  return (
    <View style={divided && [styles.divided, { borderTopColor: colors.line }]}>
      {!combined && (includeWeb || kind === "web") ? (
        <View style={styles.label} accessible accessibilityRole="header">
          <Icon name={kind === "web" ? "globe" : "book"} size={16} color={colors.accentText} />
          <AppText tone="accent" style={styles.labelText}>{kind === "web" ? "Web findings" : "From the books"}</AppText>
        </View>
      ) : null}
      {!text && status === "loading" ? <PulsingStatus text={kind === "web" ? "Searching the web" : includeWeb ? "Exploring my clinical insights" : "Researching from your books"} /> : null}
      {combined ? sectionNotice : null}
      <AnswerSourcesContext.Provider value={context}>
        {text ? <View style={combined && notice ? styles.afterNotice : null}><Markdown text={text} /></View> : null}
      </AnswerSourcesContext.Provider>
      <BookImages visuals={section.bookVisuals ?? []} />
      {section.bookVisualNotice ? <SectionNotice text={section.bookVisualNotice} /> : null}
      {includeWeb && kind !== "books" ? <WebImages images={section.images ?? []} notice={section.imageNotice} /> : null}
      {additional.length > 0 ? (
        <View style={styles.additional} accessibilityLabel="Additional sources">
          <AppText variant="caption" tone="muted" style={styles.additionalLabel}>Additional sources</AppText>
          {additional.map((source) => <Citation key={source.id} source={source} />)}
        </View>
      ) : null}
      {combined ? null : sectionNotice}
      {status === "stopped" ? <SectionNotice text="Response stopped. This section may be incomplete." first={!text && !notice} /> : null}
    </View>
  );
});

// `first` is for a notice right under the byline, which already leaves the space.
export function SectionNotice({ text, failed = false, first = false }: { text: string; failed?: boolean; first?: boolean }) {
  const { colors } = useTheme();
  return (
    <View accessibilityLiveRegion="polite" testID="section-notice" style={[styles.notice, first && styles.firstNotice, { backgroundColor: failed ? colors.dangerBg : colors.noticeBg }]}>
      <AppText style={[styles.noticeText, { color: failed ? colors.dangerText : colors.noticeText }]}>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  byline: { flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 16 },
  name: textStyle("semibold", 12, 1.5),
  badge: { fontFamily: fonts.mono, fontSize: 10, lineHeight: 15, borderWidth: 1, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, marginLeft: 4 },
  divided: { borderTopWidth: 1, marginTop: 23, paddingTop: 20 },
  label: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  labelText: textStyle("semibold", 11, 1.5),
  afterNotice: { marginTop: 12 },
  additional: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 16 },
  additionalLabel: { marginRight: 2 },
  notice: { borderRadius: 5, paddingHorizontal: 12, paddingVertical: 10, marginTop: 12 },
  firstNotice: { marginTop: 0 },
  noticeText: textStyle("regular", 11, 1.7)
});
