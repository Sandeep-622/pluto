import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Platform, ScrollView, StyleSheet, TextInput, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { KeyboardEvents } from "react-native-keyboard-controller";
import type { Conversation } from "@pluto/shared/history";
import { useConversations } from "@/conversations";
import { layout } from "@/theme";
import { useMotion } from "@/ui";
import { MessageRow } from "./message-row";
import { NewMessagesButton } from "./new-messages-button";
import { nextFollowing } from "./scroll";
import { chatSlots } from "./slots";
import type { TimelineItem } from "./timeline";

type ListRef = React.ComponentRef<typeof ScrollView>;

// The newest messages are drawn first, so a long chat opens at once. The older ones are added above in small steps.
const firstBatch = 8;
const nextBatch = 4;
const batchPauseMs = 60;

type MessageListProps = { items: TimelineItem[]; conversation: Conversation | undefined; composerFocused: RefObject<boolean> };

/*
 * A plain ScrollView on purpose. A virtualized list guesses the height of rows it has not drawn, so "scroll to the end"
 * stopped partway in long chats. Here every height is real, and a chat has at most 100 messages.
 * Give it a key per chat, so each chat opens at its newest message.
 */
export function MessageList({ items, conversation, composerFocused }: MessageListProps) {
  const list = useRef<ListRef>(null);
  const position = useRef({ offset: 0, viewport: 0, content: 0 });
  const following = useRef(true);
  const dragging = useRef(false);
  // From a reveal until the next drag or request for the end. Late scroll events and the closing keyboard can pass near
  // the end meanwhile, which must not count as being there.
  const revealing = useRef(false);
  const revealed = useRef<string | null>(null);
  const rowTops = useRef(new Map<string, number>());
  const [shown, setShown] = useState(firstBatch);
  const [placed, setPlaced] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const conversationId = conversation?.id ?? null;
  const reveal = useConversations((state) => state.reveal);

  const hidden = Math.max(0, items.length - shown);
  const visible = useMemo(() => items.slice(hidden), [items, hidden]);

  const followEnd = useCallback(() => {
    // The keyboard closing or the list opening can move a row that was just revealed, so it is put back until the next touch.
    const top = rowTops.current.get(revealed.current ?? "");
    if (top !== undefined) list.current?.scrollTo({ y: Math.max(0, top - 10), animated: false });
    else if (following.current && !dragging.current) list.current?.scrollToEnd({ animated: false });
  }, []);
  // Android can report the new size before it applies it, so the jump is repeated one frame later.
  const followEndTwice = useCallback(() => {
    followEnd();
    requestAnimationFrame(followEnd);
  }, [followEnd]);

  useEffect(() => {
    if (!placed || hidden === 0) return;
    const timer = setTimeout(() => setShown((count) => count + nextBatch), batchPauseMs);
    return () => clearTimeout(timer);
  }, [placed, hidden]);

  // A new row at the end keeps the window's start in place.
  const lastId = items.at(-1)?.id;
  const [known, setKnown] = useState({ lastId, count: items.length });
  if (known.lastId !== lastId || known.count !== items.length) {
    setKnown({ lastId, count: items.length });
    if (known.lastId !== lastId && items.length > known.count) setShown((count) => count + items.length - known.count);
  }
  // Calculators this person adds are not news to them.
  const messageCount = useMemo(() => items.filter((item) => item.message).length, [items]);
  const previousCount = useRef(messageCount);
  const endRequests = useConversations((state) => state.endRequests);
  useEffect(() => {
    following.current = true;
    revealing.current = false;
    revealed.current = null;
    followEnd();
  }, [endRequests, followEnd]);
  useEffect(() => {
    const added = messageCount - previousCount.current;
    previousCount.current = messageCount;
    if (added > 0 && !following.current) setUnseen((count) => count + added);
  }, [messageCount]);

  const smooth = useMotion(true) ?? false;
  const revealRow = useCallback((id: string) => {
    const top = rowTops.current.get(id);
    if (top === undefined) return false;
    following.current = false;
    revealing.current = true;
    revealed.current = id;
    // A list that has only just opened starts at the row instead of travelling to it.
    list.current?.scrollTo({ y: Math.max(0, top - 10), animated: smooth && position.current.content > 0 });
    return true;
  }, [smooth]);
  const pendingReveal = useRef<string | null>(null);
  const [drawnFor, setDrawnFor] = useState(reveal);
  if (drawnFor !== reveal) {
    setDrawnFor(reveal);
    const index = items.findIndex((item) => item.id === reveal?.id);
    if (index !== -1 && index < hidden) setShown(items.length - index);
  }
  useEffect(() => {
    if (reveal) pendingReveal.current = revealRow(reveal.id) ? null : reveal.id;
  }, [reveal, revealRow]);

  const placeRow = useCallback((id: string, event: LayoutChangeEvent) => {
    rowTops.current.set(id, event.nativeEvent.layout.y);
    if (pendingReveal.current === id && revealRow(id)) pendingReveal.current = null;
  }, [revealRow]);

  // A calculator's field can sit where the keyboard opens. The composer moves by itself and is skipped.
  useEffect(() => {
    const subscription = KeyboardEvents.addListener("keyboardDidShow", () => {
      const input = TextInput.State.currentlyFocusedInput();
      if (!input || composerFocused.current) return;
      revealed.current = null;
      const scroller = list.current?.getNativeScrollRef();
      scroller?.measureInWindow((_x, listTop, _width, listHeight) => {
        input.measureInWindow((_inputX, inputTop, _inputWidth, inputHeight) => {
          const covered = inputTop + inputHeight + 16 - (listTop + listHeight);
          if (covered > 0) list.current?.scrollTo({ y: position.current.offset + covered, animated: true });
        });
      });
    });
    return () => subscription.remove();
  }, [composerFocused]);

  function handleScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = { offset: nativeEvent.contentOffset.y, viewport: nativeEvent.layoutMeasurement.height, content: nativeEvent.contentSize.height };
    if (!revealing.current) following.current = nextFollowing(following.current, next, position.current.offset);
    position.current = next;
    if (following.current && unseen > 0) setUnseen(0);
  }

  function endDrag() {
    dragging.current = false;
    followEnd();
  }

  function showEnd() {
    following.current = true;
    revealing.current = false;
    revealed.current = null;
    setUnseen(0);
    followEnd();
  }

  const ToolsUsed = chatSlots.ToolsUsed;
  return (
    <View style={styles.fill}>
      <ScrollView
        ref={list}
        testID="message-list"
        // Drawn at the top for one frame, before the first jump to the end.
        style={[styles.fill, !placed && styles.unplaced]}
        contentContainerStyle={styles.content}
        maintainVisibleContentPosition={keepPosition}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "none"}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onTouchStart={() => { revealed.current = null; }}
        onScrollBeginDrag={() => {
          dragging.current = true;
          revealing.current = false;
        }}
        onScrollEndDrag={endDrag}
        onLayout={followEndTwice}
        onContentSizeChange={() => {
          followEndTwice();
          setPlaced(true);
        }}
      >
        {visible.map((item, index) => (
          <Row key={item.id} item={item} afterCard={isCard(item) && isCard(items[hidden + index - 1])} conversation={conversation} onPlace={placeRow} />
        ))}
      </ScrollView>
      {ToolsUsed ? <View style={styles.toolsUsed} pointerEvents="box-none"><ToolsUsed conversationId={conversationId} /></View> : null}
      {unseen > 0 ? <NewMessagesButton count={unseen} onPress={showEnd} /> : null}
    </View>
  );
}

const isCard = (item: TimelineItem | undefined) => Boolean(item && (item.calculator || item.message.calc));

type RowProps = { item: TimelineItem; afterCard: boolean; conversation: Conversation | undefined; onPlace: (id: string, event: LayoutChangeEvent) => void };

// While an answer streams only its own message changes, so the other rows are skipped. A study group's rows also show
// names and roles from the chat itself, so they follow its changes.
const Row = memo(
  function Row({ item, afterCard, conversation, onPlace }: RowProps) {
    const Card = chatSlots.calculators?.Card;
    return (
      <View style={[styles.row, afterCard && styles.afterCard]} onLayout={(event) => onPlace(item.id, event)}>
        {item.message ? <MessageRow message={item.message} conversation={conversation} /> : Card ? <Card item={item.calculator} conversationId={conversation?.id ?? null} /> : null}
      </View>
    );
  },
  (before, after) =>
    before.item.message === after.item.message && before.item.calculator === after.item.calculator && before.conversation?.id === after.conversation?.id
    && before.afterCard === after.afterCard && before.onPlace === after.onPlace && (after.conversation?.type !== "group" || before.conversation === after.conversation)
);

const keepPosition = { minIndexForVisible: 0 };

const styles = StyleSheet.create({
  fill: { flex: 1 },
  unplaced: { opacity: 0 },
  content: { paddingTop: 10, paddingHorizontal: layout.chatPadding, paddingBottom: 30 },
  row: { width: "100%", maxWidth: layout.contentMaxWidth, alignSelf: "center" },
  // Messages leave enough space below them, but two calculators in a row would almost touch.
  afterCard: { marginTop: 10 },
  toolsUsed: { position: "absolute", top: 10, right: 0, left: 0, alignItems: "flex-end" }
});
