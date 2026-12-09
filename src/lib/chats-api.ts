import { apiUrl } from "./api";
import {
  cloudMessageSchema,
  conversationSummarySchema,
  roomMemberSchema,
  type CloudMessage,
  type ConversationSummary,
  type RoomMember
} from "./contract";
import type { Conversation, Message } from "./history";

export type CloudConversationsResult = {
  available: boolean;
  conversations: ConversationSummary[];
};

export function toLocalMessage(message: CloudMessage): Message {
  return {
    id: message.id,
    seq: message.seq,
    senderId: message.senderId,
    senderName: message.senderName,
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
    const parsed = data.imported;
    return { imported: parsed };
  } catch {
    return null;
  }
}

export async function createGroupRoom(token: string, title: string): Promise<ConversationSummary | null> {
  try {
    const response = await fetch(apiUrl("rooms"), {
      method: "POST",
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

export async function createRoomInvite(
  token: string,
  roomId: string
): Promise<{ code: string; expiresAt: number } | null> {
  try {
    const response = await fetch(apiUrl("rooms", `${encodeURIComponent(roomId)}/invites`), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (
      typeof data !== "object" ||
      !data ||
      !("code" in data) ||
      typeof data.code !== "string" ||
      !("expiresAt" in data) ||
      typeof data.expiresAt !== "number"
    ) {
      return null;
    }
    return { code: data.code, expiresAt: data.expiresAt };
  } catch {
    return null;
  }
}

export async function joinRoomByCode(
  token: string,
  code: string
): Promise<{ conversation: ConversationSummary; alreadyMember: boolean } | { error: string }> {
  try {
    const response = await fetch(apiUrl("rooms", "join"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code })
    });
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const msg = typeof data === "object" && data && "error" in data && typeof data.error === "string"
        ? data.error
        : "Could not join group room.";
      return { error: msg };
    }
    if (typeof data !== "object" || !data || !("conversation" in data)) {
      return { error: "Invalid server response." };
    }
    const parsed = conversationSummarySchema.safeParse(data.conversation);
    if (!parsed.success) return { error: "Invalid room metadata." };
    return {
      conversation: parsed.data,
      alreadyMember: "alreadyMember" in data && data.alreadyMember === true
    };
  } catch {
    return { error: "Could not reach the server to join this group." };
  }
}

export async function fetchRoomMembers(
  token: string,
  roomId: string,
  signal?: AbortSignal
): Promise<RoomMember[] | null> {
  try {
    const response = await fetch(apiUrl("rooms", `${encodeURIComponent(roomId)}/members`), {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      signal
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (typeof data !== "object" || !data || !("members" in data) || !Array.isArray(data.members)) return null;
    const members: RoomMember[] = [];
    for (const item of data.members) {
      const parsed = roomMemberSchema.safeParse(item);
      if (parsed.success) members.push(parsed.data);
    }
    return members;
  } catch {
    return null;
  }
}

export async function leaveRoom(token: string, roomId: string): Promise<boolean> {
  try {
    const response = await fetch(apiUrl("rooms", `${encodeURIComponent(roomId)}/members/me`), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}

export async function sendRoomMessage(
  token: string,
  roomId: string,
  payload: { text: string; includeWeb: boolean; clientMessageId: string }
): Promise<{ message: CloudMessage; shouldInvokeBot: boolean } | { error: string; status: number }> {
  try {
    const response = await fetch(apiUrl("rooms", `${encodeURIComponent(roomId)}/messages`), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const msg = typeof data === "object" && data && "error" in data && typeof data.error === "string"
        ? data.error
        : "Could not send message.";
      return { error: msg, status: response.status };
    }
    if (typeof data !== "object" || !data || !("message" in data)) {
      return { error: "Invalid message response.", status: 500 };
    }
    const parsed = cloudMessageSchema.safeParse(data.message);
    if (!parsed.success) return { error: "Invalid message payload.", status: 500 };
    return {
      message: parsed.data,
      shouldInvokeBot: "shouldInvokeBot" in data && data.shouldInvokeBot === true
    };
  } catch {
    return { error: "Could not send message. Please retry.", status: 0 };
  }
}
