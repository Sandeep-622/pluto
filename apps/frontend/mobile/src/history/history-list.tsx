import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, View } from "react-native";
import type { ConversationRow } from "@/history/conversation-view";
import { ConversationSheet, type SheetState } from "@/history/conversation-sheet";
import { HistoryRow } from "@/history/history-row";
import { emptyBody, emptyTitle, retentionNote, unavailableBody, unavailableTitle } from "@/history/history-messages";
import { type HistoryPhase, useConversationHistory } from "@/history/use-conversation-history";
import { spacing } from "@/theme";
import { AppText, Button } from "@/ui";

export function HistoryList() {
  const router = useRouter();
  const { phase, sections, notice, refreshing, refresh, retry, rename, remove } = useConversationHistory();
  const [sheet, setSheet] = useState<SheetState>(null);

  function openChat(row: ConversationRow) {
    router.push(`/c/${row.id}`);
  }

  async function saveRename(row: ConversationRow, title: string) {
    const failure = await rename(row.id, title);
    if (failure === undefined) setSheet(null);
    return failure;
  }

  function removeChat(row: ConversationRow) {
    setSheet(null);
    void remove(row.id);
  }

  return (
    <>
      <SectionList
        sections={sections}
        keyExtractor={(row) => row.id}
        renderItem={({ item }) => (
          <HistoryRow row={item} onOpen={openChat} onOptions={(row) => setSheet({ mode: "actions", row })} />
        )}
        renderSectionHeader={({ section }) => (
          <AppText variant="label" tone="muted" accessibilityRole="header" style={styles.sectionHeader}>
            {section.title}
          </AppText>
        )}
        ListHeaderComponent={<HistoryHeader phase={phase} notice={notice} />}
        ListEmptyComponent={<HistoryEmpty phase={phase} message={notice} onRetry={retry} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.content}
      />
      <ConversationSheet
        sheet={sheet}
        onClose={() => setSheet(null)}
        onStartRename={(row) => setSheet({ mode: "rename", row })}
        onRemove={removeChat}
        onSaveRename={saveRename}
      />
    </>
  );
}

function HistoryHeader({ phase, notice }: { phase: HistoryPhase; notice: string }) {
  if (phase !== "ready") return null;
  return (
    <View style={styles.header}>
      <AppText variant="caption" tone="muted">
        {retentionNote}
      </AppText>
      {notice ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {notice}
        </AppText>
      ) : null}
    </View>
  );
}

function HistoryEmpty({ phase, message, onRetry }: { phase: HistoryPhase; message: string; onRetry: () => void }) {
  if (phase === "loading") {
    return <ActivityIndicator style={styles.empty} accessibilityLabel="Loading your history" />;
  }
  if (phase === "unavailable") {
    return <EmptyBlock heading={unavailableTitle} body={unavailableBody} onRetry={onRetry} />;
  }
  if (phase === "error") {
    return <EmptyBlock body={message} onRetry={onRetry} />;
  }
  return <EmptyBlock heading={emptyTitle} body={emptyBody} />;
}

function EmptyBlock({ heading, body, onRetry }: { heading?: string; body: string; onRetry?: () => void }) {
  return (
    <View style={styles.empty}>
      {heading ? (
        <AppText variant="heading" style={styles.centered}>
          {heading}
        </AppText>
      ) : null}
      <AppText tone="muted" style={styles.centered}>
        {body}
      </AppText>
      {onRetry ? <Button title="Try again" variant="secondary" accessibilityLabel="Try again" onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl },
  header: { gap: spacing.xs, paddingBottom: spacing.md },
  sectionHeader: { paddingTop: spacing.lg, paddingBottom: spacing.xs },
  empty: { alignItems: "center", gap: spacing.md, paddingVertical: spacing.xxl },
  centered: { textAlign: "center" }
});
