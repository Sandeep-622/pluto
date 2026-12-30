import { apiFetch, apiUrl } from "@pluto/shared/api";
import { conversationSummarySchema, type ConversationSummary } from "@pluto/shared/contract";

export type JoinResult =
  | { type: "joined"; conversation: ConversationSummary }
  | { type: "refused"; error: string }
  // No answer about the invite itself, so it may still be good.
  | { type: "unreachable" };

const refusedText = "Could not join group room.";
// Signed out meanwhile, timed out or too many requests. Server errors count as well.
const temporary = new Set([401, 408, 429]);

const fieldOf = (data: unknown, key: string): unknown => (typeof data === "object" && data !== null ? (data as Record<string, unknown>)[key] : undefined);

// The shared joinRoomByCode reports a lost connection like a refused invite. Here only a refusal may use the invite up.
export async function requestJoin(token: string, code: string): Promise<JoinResult> {
  let response: Response;
  let data: unknown;
  try {
    response = await apiFetch(apiUrl("rooms", "join"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code })
    });
    data = await response.json().catch(() => null);
  } catch {
    return { type: "unreachable" };
  }
  if (temporary.has(response.status) || response.status >= 500) return { type: "unreachable" };
  const conversation = conversationSummarySchema.safeParse(fieldOf(data, "conversation"));
  if (response.ok && conversation.success) return { type: "joined", conversation: conversation.data };
  const error = fieldOf(data, "error");
  return { type: "refused", error: typeof error === "string" && error ? error : refusedText };
}
