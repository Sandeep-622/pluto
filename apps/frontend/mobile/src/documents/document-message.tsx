import { useEffect, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { CaseView } from "@pluto/shared/cases-contract";
import { documentAnswerSection } from "@pluto/shared/document-answer";
import type { Message } from "@pluto/shared/history";
import { Answer, AnswerByline, SectionNotice } from "@/answer/answer";
import { PulsingStatus } from "@/answer/pulsing-status";
import { UserBubble } from "@/chat/user-bubble";
import { layout, useTheme } from "@/theme";
import { AppText } from "@/ui";
import { CaseLink } from "./case-link";
import { documentChat, useDocuments } from "./runtime";

// A question about a document and its answer. Both are read from the server each time and never saved on the phone.
export function DocumentMessage({ message }: { message: Message }) {
  const caseId = message.caseReference?.id ?? message.id;
  const status = useDocuments((state) => state.statuses[caseId]);
  useEffect(() => documentChat.open(caseId), [caseId]);

  if (!status) return <View style={styles.message}><PulsingStatus text="Loading document answer" /></View>;
  if (!status.view) return <LoadFailure message={status.error} onReload={() => documentChat.reload(caseId)} />;
  const { view, processing, reading } = status;
  if (!view.summary.extractedTextOnly) return <CaseLink reference={{ id: caseId }} />;
  return (
    <View testID="document-message">
      <UserBubble text={view.question ?? view.reports.at(-1)?.question ?? ""} />
      <View style={styles.message}>
        <DocumentAnswer view={view} includeWeb={message.includeWeb} progress={processing ? (reading ? "Reading your document" : "Finding supporting sources") : null} />
      </View>
    </View>
  );
}

function DocumentAnswer({ view, includeWeb, progress }: { view: CaseView; includeWeb: boolean; progress: string | null }) {
  const sections = useMemo(() => {
    const report = view.reports.at(-1);
    const section = report && documentAnswerSection(report);
    return section ? [section] : null;
  }, [view]);
  if (sections) return <Answer sections={sections} includeWeb={includeWeb} loading={false} />;
  return (
    <>
      <AnswerByline includeWeb={includeWeb} />
      {progress ? <PulsingStatus text={progress} /> : <SectionNotice text={outcome(view)} first />}
    </>
  );
}

function outcome({ summary }: CaseView): string {
  if (summary.status === "draft") return "The upload has not completed. No automatic retry will be made.";
  if (summary.status === "cancelled") return "Response stopped.";
  return summary.notice || "I couldn't complete this answer.";
}

function LoadFailure({ message, onReload }: { message: string; onReload: () => void }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="alert" testID="document-failure" style={[styles.failure, { backgroundColor: colors.noticeBg }]}>
      <AppText variant="caption" style={[styles.failureText, { color: colors.warningText }]}>{message}</AppText>
      <Pressable accessibilityRole="button" testID="reload-document" onPress={onReload} style={styles.reload}>
        <AppText variant="caption" style={{ color: colors.warningText }}>Reload document status</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  message: { marginBottom: 35 },
  failure: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 5, paddingHorizontal: 13, marginBottom: 8 },
  failureText: { flex: 1, paddingVertical: 10 },
  reload: { flexShrink: 1, minHeight: layout.touch, justifyContent: "center" }
});
