import type { ComponentType } from "react";
import type { CalcItem } from "@pluto/shared/calculators/history";
import type { Conversation, Message } from "@pluto/shared/history";
import type { ConversationState } from "@/conversations";

/*
 * Where calculators, documents, study groups and the drawer plug into the chat screen. Each feature sets its own fields on
 * `chatSlots` below. An empty slot shows nothing, except Tools and Attach, which show a disabled button.
 */
export type ChatSlots = {
  calculators?: {
    // Called as a hook. Null is New case, before it has an ID.
    useItems: (conversationId: string | null) => CalcItem[];
    // Drawn in the message flow, after the message named by item.afterId.
    Card: ComponentType<{ item: CalcItem; conversationId: string | null }>;
    keepNewChatItems: (conversationId: string) => void;
    deleteItems: (conversationId: string) => void;
  };
  // Composer row, in every chat. After adding a card, call conversationStore.reveal(item.id).
  ToolsButton?: ComponentType<{ conversationId: string | null; disabled: boolean }>;
  // Floats at the top right of the messages. Return null until a calculation is finished.
  ToolsUsed?: ComponentType<{ conversationId: string | null }>;

  // Direct chats only, as on the web.
  AttachButton?: ComponentType<{ conversationId: string | null; disabled: boolean }>;
  // The chosen file, above the composer. Direct chats only.
  Attachment?: ComponentType<{ conversationId: string | null }>;
  // A direct chat message with caseReference.extractedTextOnly. Draws the question and its answer.
  DocumentMessage?: ComponentType<{ message: Message }>;
  // Any other message with a caseReference, in every chat. Links to the case on the web.
  CaseLink?: ComponentType<{ reference: NonNullable<Message["caseReference"]> }>;

  // Every message of a study group: other people's, this person's, shared calculators and Medeula's answers.
  GroupMessage?: ComponentType<{ message: Message; conversation: Conversation }>;
  // An empty study group.
  GroupWelcome?: ComponentType<{ conversation: Conversation }>;
  // The @mention list, above the composer. Study groups only.
  GroupSuggestions?: ComponentType<{ text: string; caret: number; onReplace: (text: string, caret: number) => void }>;
  // Top bar buttons of a study group, and the panel under the bar.
  GroupActions?: ComponentType<{ conversation: Conversation }>;
  GroupPanel?: ComponentType<{ conversation: Conversation }>;
  // Opens the Create Group form from the top bar of a direct chat.
  onCreateGroup?: () => void;
  // Called as a hook. Whether that form is open, which keeps the button filled.
  useCreatingGroup?: () => boolean;

  // The three-dot menu after the chat's title.
  TitleMenu?: ComponentType<{ conversation: Conversation; disabled: boolean }>;

  // Tried in order before a direct question is sent. The first that accepts takes over, and clears the draft itself.
  senders?: { accepts: (state: ConversationState) => boolean; send: (text: string) => void }[];
};

export const chatSlots: ChatSlots = {};
