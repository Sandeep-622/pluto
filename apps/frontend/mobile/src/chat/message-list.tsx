import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import type { FeedbackValue, Source } from "@pluto/shared/contract";
import { layout, spacing } from "@/theme";
import { MessageRow } from "./message-row";
import { isNearBottom } from "./scroll";
import { SourceSheet } from "./source-sheet";
import type { ChatMessage } from "./types";

type MessageListProps = {
  messages: ChatMessage[];
  onFeedback: (message: ChatMessage, value: FeedbackValue) => void;
  header?: ReactElement;
  empty?: ReactElement;
};

export function MessageList({ messages, onFeedback, header, empty }: MessageListProps) {
  const listRef = useRef<FlatList<ChatMessage>>(null);
  // The list follows new text until the reader scrolls away from the end. Sending a question always resumes following.
  const following = useRef(true);
  const [source, setSource] = useState<Source | null>(null);
  const openSource = useCallback((next: Source) => setSource(next), []);
  const closeSource = useCallback(() => setSource(null), []);

  const lastMessage = messages.at(-1);
  const lastId = lastMessage?.id;
  const lastRole = lastMessage?.role;
  useEffect(() => {
    if (lastRole === "user") following.current = true;
  }, [lastId, lastRole]);

  const renderItem = useCallback(
    ({ item }: { item: ChatMessage }) => <MessageRow message={item} onFeedback={onFeedback} onCitation={openSource} />,
    [onFeedback, openSource]
  );

  return (
    <View style={styles.container}>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={64}
        onScroll={(event) => {
          following.current = isNearBottom(event.nativeEvent);
        }}
        onContentSizeChange={() => {
          if (following.current) listRef.current?.scrollToEnd({ animated: false });
        }}
      />
      <SourceSheet source={source} onClose={closeSource} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flexGrow: 1, gap: 26, paddingTop: 10, paddingBottom: spacing.lg, paddingHorizontal: layout.chatPadding }
});
