import type { CalcItem } from "@pluto/shared/calculators/history";
import type { Message } from "@pluto/shared/history";
import { chatSlots } from "@/chat/slots";
import { activeConversation } from "@/conversations";
import { openCreateGroup, useCreateGroupOpen } from "./create-group-state";
import { GroupActions, GroupPanel } from "./group-members";
import { GroupMessage } from "./group-message";
import { GroupSuggestions } from "./group-suggestions";
import { GroupWelcome } from "./group-welcome";
import { sender } from "./runtime";

// Call once, where the app starts. Render <GroupsHost /> beside the chat screen as well.
export function registerGroups(): void {
  Object.assign(chatSlots, { GroupActions, GroupMessage, GroupPanel, GroupSuggestions, GroupWelcome, onCreateGroup: openCreateGroup, useCreatingGroup: useCreateGroupOpen });
  chatSlots.senders = [
    ...(chatSlots.senders ?? []),
    { accepts: (state) => activeConversation(state)?.type === "group", send: (text) => void sender.send(text) }
  ];
}

// The group's calculators, for the "Tools used" list.
export function sharedCalculators(messages: Message[]): CalcItem[] {
  return messages.flatMap(({ id, calc }) => (calc ? [{ id, toolId: calc.toolId, state: calc.state, afterId: id, at: 0, result: calc.result }] : []));
}
