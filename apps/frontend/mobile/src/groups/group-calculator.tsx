import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import type { Message } from "@pluto/shared/history";
import { conversationStore } from "@/conversations";
import { CalculatorCard, type ToolState } from "@/tools";
import { useObservable } from "./observable";
import { calcSaves, sender } from "./runtime";

type GroupCalculatorProps = { message: Message; roomId: string; byline: string; canDelete: boolean };

// A calculator every member sees and can fill in.
export function GroupCalculator({ message, roomId, byline, canDelete }: GroupCalculatorProps) {
  const draft = useObservable(calcSaves.drafts, (drafts) => drafts[message.id]);
  const onStateChange = useCallback((state: ToolState, result: string | null) => calcSaves.change(roomId, message, { state, result }), [roomId, message]);
  const onDelete = useCallback(() => {
    void sender.deleteCalculator(roomId, message).then((deleted) => {
      if (deleted) calcSaves.drop(message.id);
    });
  }, [roomId, message]);
  if (!message.calc) return null;
  return (
    <View style={styles.card} testID={`group-calculator-${message.id}`}>
      <CalculatorCard
        toolId={message.calc.toolId}
        state={(draft ?? message.calc).state}
        byline={byline}
        onStateChange={onStateChange}
        onInsert={conversationStore.insertText}
        onDelete={canDelete ? onDelete : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({ card: { marginBottom: 26 } });
