import { useEffect, useRef, useState, type RefObject } from "react";
import { Keyboard, Pressable, StyleSheet, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import Svg, { Rect } from "react-native-svg";
import type { Conversation } from "@pluto/shared/history";
import { activeDraft, conversationStore, maxQuestionLength, useConversations } from "@/conversations";
import { fonts, layout, radius, useTheme } from "@/theme";
import { AppText, Icon, Notice, useMotion, type InputRef } from "@/ui";
import { ComposerPill } from "./composer-pill";
import { OnlyBooksToggle } from "./only-books-toggle";
import { chatSlots } from "./slots";

const countFrom = 1600;
const sendAppears = FadeIn.duration(140);

type ComposerProps = { conversation: Conversation | undefined; focusedRef: RefObject<boolean> };

export function Composer({ conversation, focusedRef }: ComposerProps) {
  const { colors, scheme, shadows } = useTheme();
  const input = useRef<InputRef>(null);
  const draft = useConversations(activeDraft);
  const busy = useConversations((state) => state.busy);
  const waiting = useConversations((state) => state.messagesStatus === "loading");
  const error = useConversations((state) => state.error);
  const webAvailable = useConversations((state) => state.webAvailable);
  const onlyBooks = useConversations((state) => !state.includeWeb || !state.webAvailable);
  const focusRequests = useConversations((state) => state.focusRequests);
  const [focused, setFocused] = useState(false);
  const [caret, setCaret] = useState(0);
  const isGroup = conversation?.type === "group";
  const conversationId = conversation?.id ?? null;
  const { AttachButton, Attachment, GroupSuggestions, ToolsButton } = chatSlots;

  const handledFocus = useRef(focusRequests);
  useEffect(() => {
    if (handledFocus.current === focusRequests) return;
    handledFocus.current = focusRequests;
    // Android drops the focus when it is requested while the screen is still changing from one chat to another.
    const timer = setTimeout(() => input.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [focusRequests]);

  function changeFocus(next: boolean) {
    focusedRef.current = next;
    setFocused(next);
  }

  function submit() {
    const text = draft.trim();
    if (busy || waiting || !text) return;
    Keyboard.dismiss();
    const sender = chatSlots.senders?.find((item) => item.accepts(conversationStore.getState()));
    if (sender) sender.send(text);
    else void conversationStore.send(text);
  }

  const glowing = focused || isGroup;
  return (
    <View style={styles.area}>
      {error ? <View style={styles.above}><Notice message={error} onDismiss={() => conversationStore.setError("")} /></View> : null}
      {Attachment && !isGroup ? <Attachment conversationId={conversationId} /> : null}
      {GroupSuggestions && isGroup ? (
        <GroupSuggestions
          text={draft}
          caret={caret}
          onReplace={(text, next) => {
            conversationStore.setDraft(text);
            setCaret(next);
          }}
        />
      ) : null}
      <View
        style={[
          styles.composer,
          {
            backgroundColor: colors.surface,
            borderColor: glowing ? colors.focusBorder : colors.lineStrong,
            boxShadow: glowing ? shadows.composerFocus : shadows.card
          }
        ]}
      >
        <TextInput
          ref={input}
          testID="composer-input"
          value={draft}
          onChangeText={conversationStore.setDraft}
          onSelectionChange={isGroup ? ({ nativeEvent }) => setCaret(nativeEvent.selection.end) : undefined}
          onFocus={() => changeFocus(true)}
          onBlur={() => changeFocus(false)}
          editable={!busy}
          multiline
          // Return sends the question, as it does on the web.
          submitBehavior="submit"
          returnKeyType="send"
          onSubmitEditing={submit}
          maxLength={maxQuestionLength}
          maxFontSizeMultiplier={1.4}
          placeholder={isGroup ? "Text the group... type @medeula to ask AI" : "What would you like to understand?"}
          placeholderTextColor={colors.placeholder}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          keyboardAppearance={scheme}
          testID="composer-input"
          accessibilityLabel="Your medical book question"
          style={[styles.input, { color: colors.ink }]}
        />
        <View style={styles.sendControls}>
          {draft.length > countFrom ? <AppText variant="mono" tone="muted" testID="character-count">{`${draft.length}/${maxQuestionLength}`}</AppText> : null}
          {busy ? <StopButton /> : draft.trim() ? <SendButton disabled={waiting} onPress={submit} /> : null}
        </View>
      </View>
      <View style={styles.below}>
        {isGroup ? null : AttachButton ? (
          <AttachButton conversationId={conversationId} disabled={busy} />
        ) : (
          <ComposerPill icon="paperclip" label="Attach" accessibilityLabel="Attach document" disabled />
        )}
        {ToolsButton ? <ToolsButton conversationId={conversationId} disabled={busy} /> : <ComposerPill icon="calculator" label="Tools" disabled />}
        <View style={styles.spacer} />
        <OnlyBooksToggle value={onlyBooks} disabled={busy || !webAvailable} onChange={(value) => conversationStore.setIncludeWeb(!value)} />
      </View>
    </View>
  );
}

function SendButton({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  const { colors, shadows } = useTheme();
  const fill = (pressed: boolean) =>
    disabled
      ? { backgroundColor: colors.buttonDisabledBg }
      : { backgroundColor: pressed ? colors.accentDeep : colors.accentSolid, boxShadow: pressed ? undefined : shadows.keyAccent };
  return (
    <Animated.View entering={useMotion(sendAppears)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send question"
        accessibilityState={{ disabled }}
        testID="send-button"
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [styles.send, fill(pressed)]}
      >
        <Icon name="arrow" color={disabled ? colors.buttonDisabledFg : colors.onAccent} />
      </Pressable>
    </Animated.View>
  );
}

function StopButton() {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Stop response"
      testID="stop-button"
      onPress={conversationStore.stop}
      style={({ pressed }) => [styles.send, { backgroundColor: colors.ink, transform: [{ scale: pressed ? 0.94 : 1 }] }]}
    >
      <Svg width={20} height={20} viewBox="0 0 20 20" accessible={false}>
        <Rect x={5.5} y={5.5} width={9} height={9} rx={2.25} fill={colors.paper} />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  area: { width: "100%", maxWidth: layout.contentMaxWidth + layout.chatPadding * 2, alignSelf: "center", paddingHorizontal: layout.chatPadding, paddingTop: 8, paddingBottom: 12 },
  above: { marginBottom: 8 },
  composer: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.composer,
    paddingVertical: 8,
    paddingLeft: 20,
    paddingRight: 8
  },
  input: {
    flex: 1,
    maxHeight: 150,
    paddingVertical: 6,
    paddingHorizontal: 0,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 20,
    includeFontPadding: false,
    textAlignVertical: "center"
  },
  sendControls: { flexDirection: "row", alignItems: "center", alignSelf: "flex-end", gap: 8 },
  send: { width: layout.touch, height: layout.touch, alignItems: "center", justifyContent: "center", borderRadius: radius.xl },
  below: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8, paddingHorizontal: 6 },
  spacer: { flex: 1 }
});
