import type { AnswerSection, FeedbackValue } from "@pluto/shared/contract";

export type ChatMessageStatus = "loading" | "complete" | "error" | "stopped";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  includeWeb: boolean;
  sections: AnswerSection[];
  status: ChatMessageStatus;
  // Shown under the answer when the whole answer failed.
  notice?: string;
  feedback?: FeedbackValue;
  feedbackError?: boolean;
  // Case analysis messages exist only on the web. They are shown as a note and never sent as history.
  isCaseReference: boolean;
};
