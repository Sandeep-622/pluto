// User-facing copy for the history screen, kept in one place. Pure, so the status-to-message mapping can be tested.

type HistoryFailure = "load" | "rename" | "delete" | "leave";

export const unavailableTitle = "History isn't available right now";
export const unavailableBody = "Saved chats can't be loaded right now. Try again in a little while.";
export const emptyTitle = "No chats yet";
export const emptyBody = "Chats you start will appear here, grouped by day.";
export const retentionNote = "Chats are kept for 15 days after their last update.";
export const titleRule = "Enter a title from 1 to 100 characters.";
export const goneMessage = "This chat is no longer available.";

const failureText: Record<HistoryFailure, string> = {
  load: "Could not load your history.",
  rename: "Could not rename this chat.",
  delete: "Could not delete this chat.",
  leave: "Could not leave this study group."
};

/** `status` is undefined when no HTTP response arrived (network or parse failure). */
export function failureMessage(failure: HistoryFailure, status: number | undefined): string {
  if (status === 503) return `${unavailableTitle}. Try again later.`;
  if (failure === "rename" && status === 400) return titleRule;
  const nextStep = status === undefined ? "Check your connection and try again." : "Please try again.";
  return `${failureText[failure]} ${nextStep}`;
}

/** Removing a study group only leaves it, so its wording differs from deleting a direct chat. */
export function removeCopy(isGroup: boolean): { action: string; title: string; message: string } {
  if (isGroup) {
    return {
      action: "Leave group",
      title: "Leave this study group?",
      message: "You will stop seeing it. The group and its other members are not affected."
    };
  }
  return {
    action: "Delete",
    title: "Delete this chat?",
    message: "It will be removed from your history. This cannot be undone."
  };
}
