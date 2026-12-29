// Every string here is shown to the reader. Server text is used only when the server sends it as a plain `error` field.
export const GENERIC_FAILURE = "The answer could not be completed. Please retry.";
export const INCOMPLETE_STREAM = "The connection stopped before the answer finished.";
export const RATE_LIMITED = "Please wait a moment before asking again.";
export const SESSION_ENDED = "Your session has ended. Sign in again to continue.";
export const SIGN_IN_TO_VIEW = "Sign in to view this conversation.";
export const LOAD_FAILED = "This conversation could not be loaded. Please try again.";
export const FEEDBACK_FAILED = "Feedback could not be saved. Please try again.";

export function apiFailureNotice(status: number, serverMessage: string): string {
  if (status === 401) return SESSION_ENDED;
  if (status === 429) return RATE_LIMITED;
  return serverMessage;
}

// readChatStream reports a stream that ended without `done` with a readable message. Anything else (parse or network errors) stays generic.
export function streamFailureNotice(failure: unknown): string {
  return failure instanceof Error && failure.message === INCOMPLETE_STREAM ? INCOMPLETE_STREAM : GENERIC_FAILURE;
}
