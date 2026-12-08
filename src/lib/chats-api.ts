import { apiUrl } from "./api";
import {
  cloudMessageSchema,
  conversationSummarySchema,
  type CloudMessage,
  type ConversationSummary
} from "./contract";
import type { Conversation, Message } from "./history";

export type CloudConversationsResult = {
  available: boolean;
  conversations: ConversationSummary[];
};

export function toLocalMessage(message: CloudMessage): Message {
  return {
    id: message.id,
    role: message.role,
    text: message.text,
    includeWeb: message.includeWeb,
    sections: message.sections,
    status: message.status,
    feedback: message.feedback,
    feedbackReason: message.feedbackReason
  };
}

export async function fetchCloudConversations(
  token: string,
  signal?: AbortSignal
): Promise<CloudConversationsResult | null> {
  try {
    const response = await fetch(apiUrl("conversations"), {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      signal
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (typeof data !== "object" || !data) return null;
    const available = "available" in data && data.available === true;
    const rawList = "conversations" in data && Array.isArray(data.conversations) ? data.conversations : [];
    const conversations: ConversationSummary[] = [];
    for (const item of rawList) {
      const parsed = conversationSummarySchema.safeParse(item);
      if (parsed.success) conversations.push(parsed.data);
    }
    return { available, conversations };
  } catch {
    return null;
  }
}

export async function fetchConversationMessages(
  token: string,
  conversationId: string,
  options?: { before?: string; after?: string; limit?: number },
  signal?: AbortSignal
): Promise<{ messages: CloudMessage[]; nextCursor?: string } | null> {
  try {
    const params = new URLSearchParams();
    if (options?.before) params.set("before", options.before);
    if (options?.after) params.set("after", options.after);
    if (options?.limit) params.set("limit", String(options.limit));
    const query = params.toString();
    const url = `${apiUrl("conversations", `${encodeURIComponent(conversationId)}/messages`)}${query ? `?${query}` : ""}`;
    const response = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      signal
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (typeof data !== "object" || !data || !("messages" in data) || !Array.isArray(data.messages)) return null;
    const messages: CloudMessage[] = [];
    for (const item of data.messages) {
      const parsed = cloudMessageSchema.safeParse(item);
      if (parsed.success) messages.push(parsed.data);
    }
    const nextCursor = "nextCursor" in data && typeof data.nextCursor === "string" ? data.nextCursor : undefined;
    return { messages, nextCursor };
  } catch {
    return null;
  }
}

export async function deleteCloudConversation(token: string, conversationId: string): Promise<boolean> {
  try {
    const response = await fetch(apiUrl("conversations", encodeURIComponent(conversationId)), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}

export async function renameCloudConversation(
  token: string,
  conversationId: string,
  title: string
): Promise<ConversationSummary | null> {
  try {
    const response = await fetch(apiUrl("conversations", encodeURIComponent(conversationId)), {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ title })
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (typeof data !== "object" || !data || !("conversation" in data)) return null;
    const parsed = conversationSummarySchema.safeParse(data.conversation);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function importLocalConversations(
  token: string,
  conversations: Conversation[]
): Promise<{ imported: number } | null> {
  if (!conversations.length) return { imported: 0 };
  try {
    const response = await fetch(apiUrl("conversations"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ conversations: conversations.slice(0, 30) })
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (typeof data !== "object" || !data || !("imported" in data) || typeof data.imported !== "number") return null;
    return { imported: data.imported };
  } catch {
    return null;
  }
}
