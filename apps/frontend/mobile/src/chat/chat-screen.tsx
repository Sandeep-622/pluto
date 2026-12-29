import { useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import type { CalcItem } from "@pluto/shared/calculators/history";
import { activeConversation, activeMessages, conversationStore, useConversations } from "@/conversations";
import { DrawerContent } from "@/drawer/drawer-content";
import { DrawerLayout } from "@/drawer/drawer-layout";
import { AppText, Button, DotGrid, KeyboardFrame, Notice, Screen, Spinner, useMotion } from "@/ui";
import { Composer } from "./composer";
import { EmptyChatGreeting } from "./empty-chat";
import { MessageList } from "./message-list";
import { ParticleField } from "./particle-field";
import { chatSlots } from "./slots";
import { buildTimeline } from "./timeline";
import { TopBar } from "./top-bar";

const backdropFade = FadeOut.duration(1800);
const noCalculators: CalcItem[] = [];
const useNoCalculators = () => noCalculators;

export function ChatScreen() {
  const ready = useConversations((state) => state.ready);
  const activeId = useConversations((state) => state.activeId);
  const conversation = useConversations(activeConversation);
  const messages = useConversations(activeMessages);
  const status = useConversations((state) => state.messagesStatus);
  const storageError = useConversations((state) => state.storageError);
  // Slots are filled before the first render and never change after it, so this is always the same hook.
  const useCalculators = chatSlots.calculators?.useItems ?? useNoCalculators;
  const calculators = useCalculators(activeId);
  const items = useMemo(() => buildTimeline(messages, calculators), [messages, calculators]);
  const composerFocused = useRef(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const exiting = useMotion(backdropFade);

  useEffect(() => {
    const stops = [
      conversationStore.onStarted((id) => chatSlots.calculators?.keepNewChatItems(id)),
      conversationStore.onRemoved((id) => chatSlots.calculators?.deleteItems(id))
    ];
    return () => stops.forEach((stop) => stop());
  }, []);

  if (!ready) return null;
  const empty = items.length === 0 && status === "ready";
  const { GroupPanel, GroupWelcome } = chatSlots;

  return (
    <DrawerLayout open={drawerOpen} onClose={() => setDrawerOpen(false)} drawer={<DrawerContent onClose={() => setDrawerOpen(false)} />}>
      {/* KeyboardFrame clears the bottom inset itself, so it can shrink under the keyboard. */}
      <Screen style={styles.screen}>
        {empty ? (
          <Animated.View exiting={exiting} style={StyleSheet.absoluteFill} pointerEvents="none">
            <DotGrid />
            <ParticleField />
          </Animated.View>
        ) : null}
        <TopBar
          conversation={conversation}
          onOpenDrawer={() => {
            Keyboard.dismiss();
            setDrawerOpen(true);
          }}
        />
        {conversation?.type === "group" && GroupPanel ? <GroupPanel conversation={conversation} /> : null}
        {storageError ? <View style={styles.warning}><Notice message={storageError} /></View> : null}
        <KeyboardFrame>
          <View style={empty ? styles.greeting : styles.messages}>
            {items.length > 0 ? (
              <MessageList key={activeId ?? "new"} items={items} conversation={conversation} composerFocused={composerFocused} />
            ) : empty ? (
              conversation?.type === "group" && GroupWelcome ? <GroupWelcome conversation={conversation} /> : <EmptyChatGreeting />
            ) : (
              <ChatPlaceholder failed={status === "failed"} />
            )}
          </View>
          <Composer conversation={conversation} focusedRef={composerFocused} />
          {empty ? <View style={styles.below} /> : null}
        </KeyboardFrame>
      </Screen>
    </DrawerLayout>
  );
}

function ChatPlaceholder({ failed }: { failed: boolean }) {
  return (
    <View style={styles.placeholder}>
      {failed ? (
        <>
          <AppText tone="copy" style={styles.centered}>This chat is not saved on this phone and could not be loaded.</AppText>
          <Button variant="secondary" title="Try again" testID="retry-chat" onPress={conversationStore.refresh} />
        </>
      ) : (
        <Spinner label="Loading chat" />
      )}
    </View>
  );
}

// The empty chat keeps the composer about two thirds down, within thumb reach, like the web at phone width.
const styles = StyleSheet.create({
  screen: { paddingBottom: 0 },
  warning: { marginTop: 10, marginHorizontal: 26 },
  greeting: { flexGrow: 2.2, flexBasis: 0, justifyContent: "flex-end", paddingBottom: 2 },
  below: { flexGrow: 1, flexBasis: 0 },
  messages: { flex: 1 },
  placeholder: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, paddingHorizontal: 40 },
  centered: { textAlign: "center" }
});
