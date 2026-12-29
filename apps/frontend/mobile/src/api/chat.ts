import { apiUrlFor } from "@pluto/shared/api";
import {
  cloudMessageSchema,
  feedbackRequestSchema,
  feedbackValueSchema,
  type ChatEvent,
  type ChatRequest,
  type CloudMessage,
  type FeedbackValue
} from "@pluto/shared/contract";
import { readChatStream } from "@pluto/shared/stream";
import { fetch as expoFetch } from "expo/fetch";
import { z } from "zod";
import { GENERIC_FAILURE } from "@/chat/errors";
import { ApiError, apiRequest } from "@/api/client";
import { config } from "@/config";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

const serverErrorSchema = z.object({ error: z.string().min(1).max(300) });
const feedbackResponseSchema = z.object({ ok: z.literal(true), feedback: feedbackValueSchema });
const messagePageSchema = z.object({
  messages: z.array(z.unknown()).max(MAX_PAGE_SIZE),
  nextCursor: z.string().min(1).max(120).optional()
});

type MessagePage = { messages: CloudMessage[]; nextCursor?: string };

// Streams one answer. Uses expo/fetch because the global fetch cannot read the response body as it arrives.
// A 200 response alone is not success: readChatStream resolves only after a `done` event.
export async function streamChatAnswer({ token, request, signal, onEvent }: {
  token: string;
  request: ChatRequest;
  signal: AbortSignal;
  onEvent: (event: ChatEvent) => void;
}): Promise<void> {
  const response = await expoFetch(apiUrlFor(config.apiBaseUrl, "chat"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(request),
    signal
  });
  if (!response.ok) throw new ApiError(response.status, await readServerMessage(response));
  await readChatStream(response, onEvent);
}

export async function submitFeedback({ token, messageId, feedback, includeWeb, conversationId, sessionId }: {
  token: string;
  messageId: string;
  feedback: FeedbackValue;
  includeWeb: boolean;
  conversationId: string;
  sessionId: string;
}): Promise<void> {
  const body = feedbackRequestSchema.parse({ messageId, feedback, includeWeb, conversationId, sessionId });
  const data = await apiRequest({ path: "feedback", method: "POST", body, token });
  feedbackResponseSchema.parse(data);
}

// The cursor is the server's row key of the oldest message in a page. Passing it as `before` returns the page above it;
// `after` returns the page below it. Query values are encoded by URLSearchParams and carried in the subpath.
export async function fetchMessagePage({ token, conversationId, before, after, limit = DEFAULT_PAGE_SIZE, signal }: {
  token: string;
  conversationId: string;
  before?: string;
  after?: string;
  limit?: number;
  signal?: AbortSignal;
}): Promise<MessagePage> {
  const query = new URLSearchParams({ limit: String(Math.min(limit, MAX_PAGE_SIZE)) });
  if (before) query.set("before", before);
  if (after) query.set("after", after);
  const data = await apiRequest({
    path: "conversations",
    subpath: `${encodeURIComponent(conversationId)}/messages?${query.toString()}`,
    token,
    signal
  });
  const page = messagePageSchema.parse(data);
  return { messages: page.messages.flatMap(parseMessage), nextCursor: page.nextCursor };
}

function parseMessage(item: unknown): CloudMessage[] {
  const parsed = cloudMessageSchema.safeParse(item);
  return parsed.success ? [parsed.data] : [];
}

async function readServerMessage(response: Response): Promise<string> {
  const data: unknown = await response.json().catch(() => null);
  const parsed = serverErrorSchema.safeParse(data);
  return parsed.success ? parsed.data.error : GENERIC_FAILURE;
}
