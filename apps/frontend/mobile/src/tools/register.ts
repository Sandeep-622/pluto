import { chatSlots } from "@/chat/slots";
import { ChatCalculatorCard, createToolsButton, createToolsUsed, type GroupTools } from "./chat-tools";
import { deleteChatCalculators, keepNewChatCalculators, useCalcItems } from "./use-calc-history";

// Call once, where the app starts. Without `group`, Tools is disabled in study groups.
export function registerTools(group?: GroupTools): void {
  chatSlots.calculators = { useItems: useCalcItems, Card: ChatCalculatorCard, keepNewChatItems: keepNewChatCalculators, deleteItems: deleteChatCalculators };
  chatSlots.ToolsButton = createToolsButton(group);
  chatSlots.ToolsUsed = createToolsUsed(group);
}
