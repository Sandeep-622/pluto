import { updateConversationRequestSchema, type ConversationSummary } from "@pluto/shared/contract";
import { apiRequest } from "@/api/client";
import {
  parseConversation,
  parseConversationList,
  parseDeleteResult,
  type ConversationListResult
} from "@/history/conversation-payloads";

export async function listConversations(token: string, signal?: AbortSignal): Promise<ConversationListResult> {
  const payload = await apiRequest({ path: "conversations", token, signal });
  return parseConversationList(payload);
}

export async function renameConversation(token: string, id: string, title: string): Promise<ConversationSummary> {
  const body = updateConversationRequestSchema.parse({ title });
  const payload = await apiRequest({ path: "conversations", subpath: encodeURIComponent(id), method: "PATCH", body, token });
  return parseConversation(payload);
}

export async function deleteConversation(token: string, id: string): Promise<void> {
  const payload = await apiRequest({ path: "conversations", subpath: encodeURIComponent(id), method: "DELETE", token });
  parseDeleteResult(payload);
}
