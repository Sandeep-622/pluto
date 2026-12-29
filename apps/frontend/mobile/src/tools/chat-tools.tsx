import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { CalcItem } from "@pluto/shared/calculators/history";
import type { Message } from "@pluto/shared/history";
import { ComposerPill } from "@/chat/composer-pill";
import { activeConversation, activeMessages, conversationStore, useConversations } from "@/conversations";
import { CalculatorCard, type CalculatorCardProps } from "./calculator-card";
import { ToolsMenu } from "./tools-menu";
import { ToolsUsedMenu } from "./tools-used-menu";
import { addCalculator, removeCalculator, updateCalculator, useCalcItems } from "./use-calc-history";

// How a study group shares its calculators. Everyone in the group sees them, so they are not kept on this phone.
export type GroupTools = {
  share: (toolId: string, toolName: string) => Promise<void>;
  shared: (messages: Message[]) => CalcItem[];
};

type ChatProps = { conversationId: string | null };

const openCard = (item: CalcItem) => conversationStore.reveal(item.id);

export function ChatCalculatorCard({ item, conversationId }: ChatProps & { item: CalcItem }) {
  const { id } = item;
  const onStateChange = useCallback<NonNullable<CalculatorCardProps["onStateChange"]>>((state, result) => updateCalculator(conversationId, id, state, result), [conversationId, id]);
  const onClose = useCallback(() => removeCalculator(conversationId, id), [conversationId, id]);
  return (
    <View style={styles.card}>
      <CalculatorCard toolId={item.toolId} state={item.state} onStateChange={onStateChange} onClose={onClose} onInsert={conversationStore.insertText} />
    </View>
  );
}

export function createToolsButton(group: GroupTools | undefined) {
  return function ToolsButton({ conversationId, disabled }: ChatProps & { disabled: boolean }) {
    const [open, setOpen] = useState(false);
    const isGroup = useConversations((state) => activeConversation(state)?.type === "group");
    // A card is placed after the last message, so that has to be known first.
    const ready = useConversations((state) => state.messagesStatus === "ready");

    function openTool(toolId: string, toolName: string) {
      if (isGroup) return void group?.share(toolId, toolName);
      const lastMessage = activeMessages(conversationStore.getState()).at(-1);
      conversationStore.reveal(addCalculator(conversationId, toolId, lastMessage?.id ?? null));
    }

    return (
      <>
        <ComposerPill icon="calculator" label="Tools" testID="tools-button" expanded={open} disabled={disabled || !ready || (isGroup && !group)} onPress={() => setOpen(true)} />
        <ToolsMenu open={open} onClose={() => setOpen(false)} onOpenTool={openTool} />
      </>
    );
  };
}

export function createToolsUsed(group: GroupTools | undefined) {
  function GroupToolsUsed({ shared }: Pick<GroupTools, "shared">) {
    const messages = useConversations(activeMessages);
    const items = useMemo(() => shared(messages), [shared, messages]);
    return <ToolsUsedMenu items={items} onOpen={openCard} />;
  }

  function OwnToolsUsed({ conversationId }: ChatProps) {
    return <ToolsUsedMenu items={useCalcItems(conversationId)} onOpen={openCard} />;
  }

  return function ToolsUsed({ conversationId }: ChatProps) {
    const isGroup = useConversations((state) => activeConversation(state)?.type === "group");
    if (!isGroup) return <OwnToolsUsed conversationId={conversationId} />;
    return group ? <GroupToolsUsed shared={group.shared} /> : null;
  };
}

const styles = StyleSheet.create({ card: { marginBottom: 26 } });
