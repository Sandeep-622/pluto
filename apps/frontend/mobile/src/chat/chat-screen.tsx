import { useCallback, useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { DrawerContent } from "@/drawer/drawer-content";
import { DrawerLayout } from "@/drawer/drawer-layout";
import { DotGrid, KeyboardFrame, Screen } from "@/ui";
import { Composer } from "./composer";
import { EmptyChatGreeting } from "./empty-chat";
import { MessageList } from "./message-list";
import { ParticleField } from "./particle-field";
import { TopBar } from "./top-bar";
import { useChat } from "./use-chat";
import { useMessageFeedback } from "./use-feedback";

const backdropFade = FadeOut.duration(1800);

export function ChatScreen() {
  const chat = useChat();
  const sendFeedback = useMessageFeedback({ conversationId: chat.conversationId, updateMessage: chat.updateMessage });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const empty = chat.messages.length === 0;

  function openDrawer() {
    Keyboard.dismiss();
    setDrawerOpen(true);
  }

  function startNewChat() {
    chat.startNewChat();
    closeDrawer();
  }

  return (
    <DrawerLayout
      open={drawerOpen}
      onClose={closeDrawer}
      drawer={<DrawerContent newChatSelected={empty} busy={chat.busy} onNewChat={startNewChat} />}
    >
      {/* KeyboardFrame clears the bottom inset itself, so it can shrink under the keyboard. */}
      <Screen style={styles.screen}>
        {empty ? (
          <Animated.View exiting={backdropFade} style={StyleSheet.absoluteFill} pointerEvents="none">
            <DotGrid />
            <ParticleField />
          </Animated.View>
        ) : null}
        <TopBar onOpenDrawer={openDrawer} />
        <KeyboardFrame>
          <View style={empty ? styles.greeting : styles.messages}>
            {empty ? <EmptyChatGreeting /> : <MessageList messages={chat.messages} onFeedback={sendFeedback} />}
          </View>
          <Composer
            busy={chat.busy}
            includeWeb={chat.includeWeb}
            onIncludeWebChange={chat.setIncludeWeb}
            onSend={chat.send}
            onStop={chat.stop}
          />
          {empty ? <View style={styles.below} /> : null}
        </KeyboardFrame>
      </Screen>
    </DrawerLayout>
  );
}

// The empty chat keeps the composer about two thirds down, within thumb reach, like the web at phone width.
const styles = StyleSheet.create({
  screen: { paddingBottom: 0 },
  greeting: { flexGrow: 2.2, flexBasis: 0, justifyContent: "flex-end", paddingBottom: 2 },
  below: { flexGrow: 1, flexBasis: 0 },
  messages: { flex: 1 }
});
