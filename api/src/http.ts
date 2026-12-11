import type { HttpRequest, HttpResponseInit } from "@azure/functions";
import { randomUUID } from "node:crypto";
import { ReadableStream } from "node:stream/web";
import {
  applyChatEventToSections,
  answerHistoryTurn,
  chatRequestSchema,
  createRoomRequestSchema,
  feedbackRequestSchema,
  hasMedeulaMention,
  importConversationsRequestSchema,
  joinRoomRequestSchema,
  profileRequestSchema,
  realtimeNegotiateRequestSchema,
  roomAskRequestSchema,
  roomMessageRequestSchema,
  stripMedeulaMention,
  trackRequestSchema,
  trackingIdSchema,
  updateConversationRequestSchema,
  verificationDetailsSchema,
  verificationDocumentKinds,
  verificationDocumentTypes,
  verificationMaxDocumentBytes,
  type AnswerSection,
  type ChatEvent,
  type ChatRequest,
  type CloudMessage
} from "../../src/lib/contract";
import { getConfig } from "./server/config";
import { allowRoomMessage, allowVerificationSubmission, reserveRequest, reserveRoomBotQuota } from "./server/limits";
import { runChat, type ChatMetrics } from "./server/chat";
import { verifyGoogleToken, type AuthenticatedUser } from "./server/auth";
import { getVerification, saveVerification, sniffDocumentType, type VerificationDocument } from "./server/verification";
import { getProfile, recordChatAnalytics, recordFeedback, recordTrack, saveProfile, userIdFor } from "./server/analytics";
import { defaultChatStore, ForbiddenConversationError, type ChatStore } from "./server/chat-store";
import { defaultRealtimeService, type RealtimeService } from "./server/realtime";

type Kind =
  | "chat"
  | "health"
  | "feedback"
  | "profile"
  | "track"
  | "verification"
  | "conversations"
  | "conversationMessages"
  | "rooms"
  | "roomMembers"
  | "roomBlocks"
  | "roomInvites"
  | "roomMessages"
  | "roomAsk"
  | "realtimeNegotiate";

type Dependencies = {
  getConfig: () => {
    CHAT_ENABLED: "true" | "false";
    ENABLE_WEB_SEARCH: "true" | "false";
    GOOGLE_CLIENT_ID: string;
  };
  reserveRequest: typeof reserveRequest;
  reserveRoomBotQuota?: typeof reserveRoomBotQuota;
  runChat: typeof runChat;
  verifyAuth?: typeof verifyGoogleToken;
  recordAnalytics?: typeof recordChatAnalytics;
  recordFeedback?: typeof recordFeedback;
  getProfile?: typeof getProfile;
  saveProfile?: typeof saveProfile;
  recordTrack?: typeof recordTrack;
  getVerification?: typeof getVerification;
  saveVerification?: typeof saveVerification;
  chatStore?: ChatStore;
  allowRoomMessage?: (visitor: string) => boolean;
  realtime?: RealtimeService;
};

function originHeaders(request: HttpRequest): { headers: Record<string, string> } | { response: HttpResponseInit } {
  const allowed = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  if (!allowed.length || allowed.some((value) => {
    try {
      const url = new URL(value);
      return url.origin !== value || !(url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)));
    } catch { return true; }
  })) {
    console.error("Invalid API configuration: ALLOWED_ORIGINS");
    return { response: { status: 503, jsonBody: { error: "The API origins are not configured. Contact the demo administrator." } } };
  }
  const origin = request.headers.get("origin");
  if (origin && !allowed.includes(origin)) return { response: { status: 403, jsonBody: { error: "This website is not allowed to call the demo." } } };
  return { headers: {
    "Cache-Control": "no-store, no-transform",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Origin",
    ...(origin ? { "Access-Control-Allow-Origin": origin } : {})
  } };
}

async function readBytes(request: HttpRequest, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) throw new Error("Request body exceeds the demo limit.");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Request body is required.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new Error("Request body exceeds the demo limit.");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return body;
}

async function readBody(request: HttpRequest, maxBytes = 65536) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Request body is required.");
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new Error("Request body exceeds the demo limit.");
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally { reader.releaseLock(); }
}

// Two documents of up to 10 MB each, plus the form fields and multipart framing.
const verificationBodyLimit = verificationMaxDocumentBytes * 2 + 256 * 1024;

type VerificationUpload = { details: unknown; documents: VerificationDocument[] } | { error: string; status: number };

async function readVerificationUpload(request: HttpRequest): Promise<VerificationUpload> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) return { status: 415, error: "Send the verification form as multipart/form-data." };
  let form: FormData;
  try {
    const body = await readBytes(request, verificationBodyLimit);
    form = await new Response(body, { headers: { "content-type": contentType } }).formData();
  } catch {
    return { status: 413, error: "The upload is invalid or larger than two 10 MB documents." };
  }
  let details: unknown;
  try { details = JSON.parse(String(form.get("details") ?? "")); } catch { return { status: 400, error: "Fill in all of your details." }; }
  const documents: VerificationDocument[] = [];
  for (const kind of verificationDocumentKinds) {
    const label = kind === "certificate" ? "registration certificate" : "ID proof";
    const file = form.get(kind);
    if (!(file instanceof Blob) || file.size === 0) return { status: 400, error: `Upload your ${label}.` };
    if (file.size > verificationMaxDocumentBytes) return { status: 413, error: `Your ${label} is larger than 10 MB.` };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffDocumentType(bytes);
    if (!type || !(verificationDocumentTypes as readonly string[]).includes(type)) return { status: 415, error: `Your ${label} must be a PDF, JPEG, PNG or WebP file.` };
    documents.push({ kind, type, bytes, name: "name" in file && typeof file.name === "string" ? file.name : kind });
  }
  return { details, documents };
}

function historyFromStoredMessages(messages: CloudMessage[], isGroup = false): ChatRequest["history"] {
  const start = messages.map((message, index) => message.role === "user" ? index : -1).filter((index) => index >= 0).slice(isGroup ? -5 : -3)[0];
  if (start === undefined) return [];
  const turns = messages.slice(start).flatMap((message): ChatRequest["history"] => {
    if (message.role === "user") {
      const label = isGroup && message.senderName ? `[${message.senderName}]: ` : "";
      return [{ role: "user", content: `${label}${message.text}`.slice(0, 2000), includeWeb: message.includeWeb }];
    }
    const turn = answerHistoryTurn(message.sections, message.status);
    return turn ? [turn] : [];
  }).slice(-6);
  while (turns[0]?.role === "assistant" || new TextEncoder().encode(JSON.stringify(turns)).length > 50000) turns.shift();
  return turns;
}

export function createHandlers(dependencies: Dependencies = {
  getConfig,
  reserveRequest,
  runChat,
  verifyAuth: verifyGoogleToken,
  recordAnalytics: recordChatAnalytics,
  recordFeedback
}) {
  const verifyAuth = dependencies.verifyAuth ?? verifyGoogleToken;
  const recordAnalytics = dependencies.recordAnalytics ?? recordChatAnalytics;
  const saveFeedback = dependencies.recordFeedback ?? recordFeedback;
  const readProfile = dependencies.getProfile ?? getProfile;
  const writeProfile = dependencies.saveProfile ?? saveProfile;
  const track = dependencies.recordTrack ?? recordTrack;
  const readVerification = dependencies.getVerification ?? getVerification;
  const writeVerification = dependencies.saveVerification ?? saveVerification;
  const chatStore = dependencies.chatStore ?? defaultChatStore;
  const canPostRoomMessage = dependencies.allowRoomMessage ?? allowRoomMessage;
  const realtime = dependencies.realtime ?? defaultRealtimeService;
  const checkRoomBotQuota = dependencies.reserveRoomBotQuota ?? reserveRoomBotQuota;

  async function authenticate(request: HttpRequest, clientId: string, headers: Record<string, string>): Promise<{ user: AuthenticatedUser } | { response: HttpResponseInit }> {
    const authorization = request.headers.get("authorization");
    const match = authorization?.match(/^Bearer\s+(\S+)$/i);
    if (!match) return { response: { status: 401, headers, jsonBody: { error: "Sign in with Google to ask a question." } } };
    try {
      return { user: await verifyAuth(match[1], clientId) };
    } catch {
      return { response: { status: 401, headers, jsonBody: { error: "Your Google session expired or is invalid. Please sign in again." } } };
    }
  }

  async function authenticatedJson(request: HttpRequest, clientId: string, headers: Record<string, string>, invalid: string, maxBytes = 65536): Promise<{ user: AuthenticatedUser; raw: unknown } | { response: HttpResponseInit }> {
    const authResult = await authenticate(request, clientId, headers);
    if ("response" in authResult) return authResult;
    if (!request.headers.get("content-type")?.includes("application/json")) return { response: { status: 415, headers, jsonBody: { error: "Send a JSON request." } } };
    try {
      return { user: authResult.user, raw: await readBody(request, maxBytes) };
    } catch {
      return { response: { status: 400, headers, jsonBody: { error: invalid } } };
    }
  }

  async function handle(request: HttpRequest, kind: Kind): Promise<HttpResponseInit> {
    const result = originHeaders(request);
    if ("response" in result) return result.response;
    const { headers } = result;
    const allowedMethods = kind === "health" || kind === "conversationMessages"
      ? ["GET"]
      : kind === "profile" || kind === "verification"
        ? ["GET", "POST"]
        : kind === "conversations"
          ? ["GET", "POST", "PATCH", "DELETE"]
          : kind === "roomMembers" || kind === "roomBlocks"
            ? ["GET", "DELETE"]
            : ["POST"];
    const needsAuthHeaders = kind !== "health";
    if (request.method === "OPTIONS") {
      const method = request.headers.get("access-control-request-method");
      const requestedHeaders = request.headers.get("access-control-request-headers")?.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean) ?? [];
      const allowedHeaders = needsAuthHeaders ? ["content-type", "authorization"] : ["content-type"];
      if ((method && !allowedMethods.includes(method)) || requestedHeaders.some((value) => !allowedHeaders.includes(value))) {
        return { status: 403, headers, jsonBody: { error: "This cross-origin request is not allowed." } };
      }
      return { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": `${allowedMethods.join(", ")}, OPTIONS`, "Access-Control-Allow-Headers": needsAuthHeaders ? "Content-Type, Authorization" : "Content-Type", "Access-Control-Max-Age": "600" } };
    }
    if (!allowedMethods.includes(request.method)) return { status: 405, headers, jsonBody: { error: "This method is not supported." } };
    let config;
    try { config = dependencies.getConfig(); } catch {
      return { status: 503, headers, jsonBody: kind !== "health" ? { error: "The server is not configured. Contact the demo administrator." } : { status: "unconfigured", webAvailable: false } };
    }
    if (kind === "health") return { headers, jsonBody: { status: config.CHAT_ENABLED === "true" ? "ok" : "paused", webAvailable: config.ENABLE_WEB_SEARCH === "true" } };

    if (kind === "profile" && request.method === "GET") {
      const authResult = await authenticate(request, config.GOOGLE_CLIENT_ID, headers);
      if ("response" in authResult) return authResult.response;
      const profile = await readProfile({ sub: authResult.user.sub, email: authResult.user.email });
      if (!profile) return { status: 503, headers, jsonBody: { error: "Your profile could not be loaded." } };
      return { status: 200, headers, jsonBody: profile };
    }

    if (kind === "verification") {
      const authResult = await authenticate(request, config.GOOGLE_CLIENT_ID, headers);
      if ("response" in authResult) return authResult.response;
      const user = { sub: authResult.user.sub, email: authResult.user.email };
      if (request.method === "GET") {
        const verification = await readVerification(user);
        if (!verification) return { status: 503, headers, jsonBody: { error: "Your verification status could not be loaded." } };
        return { status: 200, headers, jsonBody: verification };
      }
      if (!allowVerificationSubmission(user.sub)) {
        return { status: 429, headers: { ...headers, "Retry-After": "3600" }, jsonBody: { error: "You have sent several verification submissions this hour. Please try again later." } };
      }
      const upload = await readVerificationUpload(request);
      if ("error" in upload) return { status: upload.status, headers, jsonBody: { error: upload.error } };
      const parsed = verificationDetailsSchema.safeParse(upload.details);
      if (!parsed.success) return { status: 400, headers, jsonBody: { error: parsed.error.issues[0]?.message ?? "Check your details and try again." } };
      const saved = await writeVerification(user, parsed.data, upload.documents);
      if (saved.ok) return { status: 200, headers, jsonBody: saved.verification };
      if (saved.reason === "already_verified") return { status: 409, headers, jsonBody: { error: "Your account is already verified." } };
      return { status: 503, headers, jsonBody: { error: saved.reason === "unavailable" ? "Verification is not available right now. Please try again later." : "Your verification could not be submitted. Please try again." } };
    }

    if (kind === "conversations" || kind === "conversationMessages") {
      const authResult = await authenticate(request, config.GOOGLE_CLIENT_ID, headers);
      if ("response" in authResult) return authResult.response;
      const uid = userIdFor(authResult.user.sub);
      const storeUser = { userId: uid, name: authResult.user.name };
      const rawId = request.params?.id?.trim();

      if (kind === "conversationMessages") {
        const parsedId = trackingIdSchema.safeParse(rawId);
        if (!parsedId.success) return { status: 400, headers, jsonBody: { error: "Invalid conversation ID." } };
        if (!chatStore.isAvailable()) return { status: 503, headers, jsonBody: { error: "Cloud chat storage is not configured." } };
        const url = new URL(request.url);
        const before = url.searchParams.get("before") ?? undefined;
        const after = url.searchParams.get("after") ?? undefined;
        const rawLimit = url.searchParams.get("limit");
        const limit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined;
        const page = await chatStore.listMessages(uid, parsedId.data, {
          before,
          after,
          limit: Number.isFinite(limit) ? limit : undefined
        });
        if (!page) return { status: 404, headers, jsonBody: { error: "Conversation not found." } };
        return { status: 200, headers, jsonBody: page };
      }

      if (request.method === "GET") {
        if (!chatStore.isAvailable()) return { status: 200, headers, jsonBody: { conversations: [], available: false } };
        const conversations = await chatStore.listConversations(uid);
        // The viewer's own room user ID, so the client can tell its messages from other members' messages.
        return { status: 200, headers, jsonBody: { conversations, available: true, viewerId: uid } };
      }

      if (request.method === "POST") {
        if (!chatStore.isAvailable()) return { status: 503, headers, jsonBody: { error: "Cloud chat storage is not configured." } };
        if (!request.headers.get("content-type")?.includes("application/json")) return { status: 415, headers, jsonBody: { error: "Send a JSON request." } };
        let raw: unknown;
        try { raw = await readBody(request, 1_048_576); } catch {
          return { status: 400, headers, jsonBody: { error: "Import payload is invalid or exceeds 1 MB." } };
        }
        const parsed = importConversationsRequestSchema.safeParse(raw);
        if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Invalid conversation import payload." } };
        const summary = await chatStore.importConversations(storeUser, parsed.data.conversations);
        return { status: 200, headers, jsonBody: summary };
      }

      const parsedId = trackingIdSchema.safeParse(rawId);
      if (!parsedId.success) return { status: 400, headers, jsonBody: { error: "Invalid conversation ID." } };
      if (!chatStore.isAvailable()) return { status: 503, headers, jsonBody: { error: "Cloud chat storage is not configured." } };

      if (request.method === "PATCH") {
        if (!request.headers.get("content-type")?.includes("application/json")) return { status: 415, headers, jsonBody: { error: "Send a JSON request." } };
        let raw: unknown;
        try { raw = await readBody(request); } catch {
          return { status: 400, headers, jsonBody: { error: "Invalid update payload." } };
        }
        const parsed = updateConversationRequestSchema.safeParse(raw);
        if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Enter a title of 1-100 characters." } };
        const updated = await chatStore.renameConversation(uid, parsedId.data, parsed.data.title);
        if (!updated) return { status: 404, headers, jsonBody: { error: "Conversation not found." } };
        return { status: 200, headers, jsonBody: { conversation: updated } };
      }

      const deleted = await chatStore.deleteConversation(uid, parsedId.data);
      if (!deleted) return { status: 404, headers, jsonBody: { error: "Conversation not found." } };
      return { status: 200, headers, jsonBody: { ok: true } };
    }

    if (kind === "realtimeNegotiate") {
      const input = await authenticatedJson(request, config.GOOGLE_CLIENT_ID, headers, "Invalid realtime negotiate request.");
      if ("response" in input) return input.response;
      if (!chatStore.isAvailable()) return { status: 200, headers, jsonBody: { enabled: false } };
      const parsed = realtimeNegotiateRequestSchema.safeParse(input.raw);
      if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Valid conversationId is required." } };
      const uid = userIdFor(input.user.sub);
      const member = await chatStore.assertMember(uid, parsed.data.conversationId);
      if (!member || member.type !== "group") return { status: 403, headers, jsonBody: { error: "You do not have access to this study group." } };
      const negotiated = realtime.negotiateRoomClient(uid, parsed.data.conversationId);
      return { status: 200, headers, jsonBody: negotiated };
    }

    if (kind === "rooms" || kind === "roomMembers" || kind === "roomBlocks" || kind === "roomInvites" || kind === "roomMessages" || kind === "roomAsk") {
      const authResult = await authenticate(request, config.GOOGLE_CLIENT_ID, headers);
      if ("response" in authResult) return authResult.response;
      if (!chatStore.isAvailable()) return { status: 503, headers, jsonBody: { error: "Cloud chat storage is not configured." } };
      const uid = userIdFor(authResult.user.sub);
      const storeUser = { userId: uid, name: authResult.user.name, picture: authResult.user.picture };

      if (kind === "rooms") {
        const action = request.params?.action?.trim();
        if (!request.headers.get("content-type")?.includes("application/json")) return { status: 415, headers, jsonBody: { error: "Send a JSON request." } };
        let raw: unknown;
        try { raw = await readBody(request); } catch {
          return { status: 400, headers, jsonBody: { error: "Invalid room request." } };
        }
        if (action === "join") {
          const parsed = joinRoomRequestSchema.safeParse(raw);
          if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Enter a valid invite code." } };
          const joined = await chatStore.joinRoomByInvite(storeUser, parsed.data.code);
          if ("error" in joined) return { status: joined.status, headers, jsonBody: { error: joined.error } };
          if (!joined.alreadyMember) {
            void realtime.publishRoomEvent(joined.conversation.id, { type: "members.changed", roomId: joined.conversation.id });
          }
          return { status: 200, headers, jsonBody: joined };
        }
        if (action) return { status: 404, headers, jsonBody: { error: "Unknown room action." } };
        const parsed = createRoomRequestSchema.safeParse(raw);
        if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Enter a group name of 1-100 characters." } };
        const conversation = await chatStore.createGroupRoom(storeUser, parsed.data.title);
        return { status: 201, headers, jsonBody: { conversation } };
      }

      const parsedId = trackingIdSchema.safeParse(request.params?.id?.trim());
      if (!parsedId.success) return { status: 400, headers, jsonBody: { error: "Invalid room ID." } };
      const roomId = parsedId.data;

      if (kind === "roomMembers") {
        if (request.method === "GET") {
          const members = await chatStore.listRoomMembers(uid, roomId);
          if (!members) return { status: 404, headers, jsonBody: { error: "Group room not found." } };
          return { status: 200, headers, jsonBody: { members } };
        }
        const rawTarget = request.params?.memberId?.trim();
        if (!rawTarget) return { status: 400, headers, jsonBody: { error: "Member ID is required." } };
        const targetId = rawTarget === "me" ? uid : rawTarget;
        if (!trackingIdSchema.safeParse(targetId).success) return { status: 400, headers, jsonBody: { error: "Invalid member ID." } };
        const removed = await chatStore.removeRoomMember(uid, roomId, targetId);
        if (!removed.ok) return { status: removed.status, headers, jsonBody: { error: removed.error } };
        // Publish while the member is still in the group so their open tab hears about it, then drop their sockets from the group.
        await realtime.publishRoomEvent(roomId, { type: "members.changed", roomId });
        await realtime.removeUserFromRoom(roomId, targetId);
        return { status: 200, headers, jsonBody: { ok: true } };
      }

      if (kind === "roomBlocks") {
        if (request.method === "GET") {
          const listed = await chatStore.listRoomBlocks(uid, roomId);
          if (!listed.ok) return { status: listed.status, headers, jsonBody: { error: listed.error } };
          return { status: 200, headers, jsonBody: { blocks: listed.blocks } };
        }
        const parsedTarget = trackingIdSchema.safeParse(request.params?.blockedId?.trim());
        if (!parsedTarget.success) return { status: 400, headers, jsonBody: { error: "Invalid member ID." } };
        const unblocked = await chatStore.unblockRoomMember(uid, roomId, parsedTarget.data);
        if (!unblocked.ok) return { status: unblocked.status, headers, jsonBody: { error: unblocked.error } };
        return { status: 200, headers, jsonBody: { ok: true } };
      }

      if (kind === "roomInvites") {
        const invite = await chatStore.createRoomInvite(uid, roomId);
        if (!invite) return { status: 404, headers, jsonBody: { error: "Group room not found." } };
        return { status: 200, headers, jsonBody: invite };
      }

      if (kind === "roomMessages") {
        const member = await chatStore.assertMember(uid, roomId);
        if (!member || member.type !== "group") return { status: 404, headers, jsonBody: { error: "Group room not found." } };
        if (!request.headers.get("content-type")?.includes("application/json")) return { status: 415, headers, jsonBody: { error: "Send a JSON request." } };
        let raw: unknown;
        try { raw = await readBody(request); } catch {
          return { status: 400, headers, jsonBody: { error: "Invalid message payload." } };
        }
        const parsed = roomMessageRequestSchema.safeParse(raw);
        if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Enter a message of 1-2,000 characters." } };
        const mentions = [...new Set(parsed.data.mentions ?? [])];
        if (mentions.length > 0) {
          // Only people who are in the group now can be mentioned. A removed member's ID is refused.
          const roster = await chatStore.listRoomMembers(uid, roomId);
          const currentIds = new Set((roster ?? []).map((item) => item.userId));
          if (mentions.some((id) => !currentIds.has(id))) return { status: 400, headers, jsonBody: { error: "Only current members of this group can be mentioned." } };
        }
        if (!canPostRoomMessage(authResult.user.sub)) return { status: 429, headers: { ...headers, "Retry-After": "60" }, jsonBody: { error: "You are sending messages too quickly. Please wait a minute." } };
        const message = await chatStore.appendMessage(storeUser, roomId, {
          id: parsed.data.clientMessageId ?? randomUUID(),
          role: "user",
          senderType: "user",
          senderId: uid,
          senderName: authResult.user.name || authResult.user.email.split("@")[0] || "Member",
          text: parsed.data.text,
          includeWeb: parsed.data.includeWeb,
          sections: [],
          status: "complete",
          mentions: mentions.length > 0 ? mentions : undefined,
          createdAt: Date.now()
        });
        void realtime.publishRoomEvent(roomId, { type: "message.created", roomId, message });
        return {
          status: 200,
          headers,
          jsonBody: { message, shouldInvokeBot: hasMedeulaMention(parsed.data.text) }
        };
      }

      // kind === "roomAsk": stream @medeula bot answer to caller & persist to room
      if (config.CHAT_ENABLED !== "true") return { status: 503, headers, jsonBody: { error: "This demo is paused by its administrator." } };
      const member = await chatStore.assertMember(uid, roomId);
      if (!member || member.type !== "group") return { status: 404, headers, jsonBody: { error: "Group room not found." } };
      if (!request.headers.get("content-type")?.includes("application/json")) return { status: 415, headers, jsonBody: { error: "Send a JSON request." } };
      let raw: unknown;
      try { raw = await readBody(request); } catch {
        return { status: 400, headers, jsonBody: { error: "Invalid bot request." } };
      }
      const parsed = roomAskRequestSchema.safeParse(raw);
      if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Enter a question of 1-2,000 characters." } };

      const quota = checkRoomBotQuota(roomId, uid);
      if (!quota.allowed) {
        return { status: 429, headers: { ...headers, "Retry-After": String(quota.retryAfterSec) }, jsonBody: { error: quota.reason } };
      }
      const reservation = dependencies.reserveRequest(authResult.user.sub);
      if (!reservation) return { status: 429, headers: { ...headers, "Retry-After": "60" }, jsonBody: { error: "This small demo is busy. Please wait a minute and try again." } };
      let released = false;
      const release = () => { if (!released) { released = true; reservation(); } };
      const cleanQuestion = stripMedeulaMention(parsed.data.question) || parsed.data.question;
      const speakerPrefix = authResult.user.name ? `[Group study room "${member.title}" — asked by ${authResult.user.name}]: ` : `[Group study room "${member.title}"]: `;
      const botMessageId = parsed.data.messageId ?? randomUUID();
      // Anything that can fail on storage between taking the slot/lock and starting the stream must give both back,
      // otherwise a storage blip would hold the room's bot lock and one of the few concurrent request slots.
      let lockId: string | undefined;
      let groupHistory: ChatRequest["history"] = [];
      let placeholder: CloudMessage | undefined;
      try {
        lockId = await chatStore.tryAcquireBotLock(roomId);
        if (!lockId) {
          release();
          return { status: 409, headers, jsonBody: { error: "Medeula is already answering a question in this group. Please wait a moment." } };
        }
        const stored = await chatStore.listMessages(uid, roomId, { limit: 15 });
        groupHistory = stored ? historyFromStoredMessages(stored.messages, true) : [];
        placeholder = await chatStore.appendMessage(storeUser, roomId, {
          id: botMessageId,
          role: "assistant",
          senderType: "assistant",
          senderId: "medeula",
          senderName: "Medeula",
          text: "",
          includeWeb: parsed.data.includeWeb,
          sections: [],
          status: "loading",
          createdAt: Date.now()
        });
      } catch (error) {
        release();
        if (lockId) await chatStore.releaseBotLock(roomId, lockId).catch(() => undefined);
        console.error("Room bot setup failed", { type: error instanceof Error ? error.name : "unknown" });
        return { status: 503, headers, jsonBody: { error: "Medeula could not start. Please try again." } };
      }
      const heldLock: string = lockId;
      const placeholderSeq: string = placeholder.seq;
      void realtime.publishRoomEvent(roomId, { type: "message.created", roomId, message: placeholder });

      const controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(190000)]);
      const encoder = new TextEncoder();
      const startedAt = Date.now();
      const metrics: ChatMetrics = { bookHits: 0, inputTokens: 0, outputTokens: 0 };
      let hadError = false;
      let cancelled = false;
      let firstTokenAt: number | undefined;
      let answerChars = 0;
      let webHits = 0;
      const errorSections = new Set<string>();
      let streamedSections: AnswerSection[] = [];
      let lastRealtimeBroadcast = 0;
      const roomChatInput: ChatRequest = {
        question: `${speakerPrefix}${cleanQuestion}`.slice(0, 2000),
        includeWeb: parsed.data.includeWeb,
        answerFormat: parsed.data.answerFormat,
        history: groupHistory,
        messageId: botMessageId,
        sessionId: parsed.data.sessionId,
        conversationId: roomId
      };

      const body = new ReadableStream<Uint8Array>({
        async start(output) {
          const emit = (event: ChatEvent) => {
            streamedSections = applyChatEventToSections(streamedSections, event);
            if (event.type === "error") { hadError = true; errorSections.add(event.section); }
            if (event.type === "delta") { firstTokenAt ??= Date.now(); answerChars += event.text.length; }
            if (event.type === "sources" && event.section !== "books") webHits = event.sources.filter((source) => source.kind === "web").length;
            if (!signal.aborted) output.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
            const now = Date.now();
            if (realtime.isEnabled() && now - lastRealtimeBroadcast >= 350) {
              lastRealtimeBroadcast = now;
              void realtime.publishRoomEvent(roomId, {
                type: "bot.delta",
                roomId,
                messageId: botMessageId,
                sections: streamedSections
              });
            }
          };
          try {
            await dependencies.runChat(roomChatInput, emit, signal, (update) => {
              if (typeof update.bookHits === "number") metrics.bookHits = update.bookHits;
              if (typeof update.inputTokens === "number") metrics.inputTokens = update.inputTokens;
              if (typeof update.outputTokens === "number") metrics.outputTokens = update.outputTokens;
            });
          } catch (error) {
            hadError = true;
            if (!signal.aborted) {
              console.error("Room bot stream failed", { type: error instanceof Error ? error.name : "unknown" });
              emit({ type: "error", section: roomChatInput.includeWeb && roomChatInput.answerFormat === "combined" ? "combined" : "books", message: "The connection ended before the answer finished. Please retry." });
            }
          } finally {
            release();
            const finalStatus: CloudMessage["status"] = signal.aborted ? "stopped" : hadError ? "error" : "complete";
            const finalSections: AnswerSection[] = streamedSections.map((section) =>
              section.status === "loading" ? { ...section, status: finalStatus } : section
            );
            await chatStore
              .updateMessage(roomId, placeholderSeq,{ sections: finalSections, status: finalStatus })
              .catch((error: unknown) => console.warn("Room bot update skipped", { type: error instanceof Error ? error.name : "unknown" }));
            await chatStore
              .releaseBotLock(roomId, heldLock)
              .catch(() => undefined);
            void realtime.publishRoomEvent(roomId, {
              type: "bot.done",
              roomId,
              messageId: botMessageId,
              status: finalStatus,
              sections: finalSections
            });
            await recordAnalytics({
              userSub: authResult.user.sub,
              userEmail: authResult.user.email,
              includeWeb: parsed.data.includeWeb,
              questionLength: cleanQuestion.length,
              historyCount: groupHistory.length,
              status: signal.aborted ? "aborted" : hadError ? "error" : "complete",
              durationMs: Date.now() - startedAt,
              bookHits: metrics.bookHits,
              inputTokens: metrics.inputTokens,
              outputTokens: metrics.outputTokens,
              messageId: botMessageId,
              sessionId: parsed.data.sessionId,
              conversationId: roomId,
              webHits,
              answerChars,
              timeToFirstTokenMs: firstTokenAt === undefined ? undefined : firstTokenAt - startedAt,
              noEvidence: metrics.bookHits === 0 && webHits === 0 && !errorSections.has("books") && !errorSections.has("combined") && !signal.aborted,
              errorSections: [...errorSections].sort().join(","),
              deployment: process.env.AZURE_OPENAI_CHAT_DEPLOYMENT
            });
            if (!cancelled) output.close();
          }
        },
        cancel() { cancelled = true; controller.abort(); release(); }
      });
      return { headers: { ...headers, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" }, body };
    }

    if (kind === "profile" || kind === "track" || kind === "feedback") {
      const input = await authenticatedJson(request, config.GOOGLE_CLIENT_ID, headers, `Invalid ${kind} request.`);
      if ("response" in input) return input.response;
      const user = { sub: input.user.sub, email: input.user.email };
      if (kind === "profile") {
        const parsed = profileRequestSchema.safeParse(input.raw);
        if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Choose a role and an age range." } };
        if (!await writeProfile(user, parsed.data)) return { status: 503, headers, jsonBody: { error: "Your profile could not be saved. Please try again." } };
        return { status: 200, headers, jsonBody: { completed: true, ...parsed.data } };
      }
      if (kind === "track") {
        const parsed = trackRequestSchema.safeParse(input.raw);
        if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Invalid tracking payload." } };
        await track(user, parsed.data);
        return { status: 204, headers };
      }
      const parsed = feedbackRequestSchema.safeParse(input.raw);
      if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Invalid feedback payload." } };
      await saveFeedback({
        userSub: user.sub,
        userEmail: user.email,
        messageId: parsed.data.messageId,
        feedback: parsed.data.feedback,
        includeWeb: parsed.data.includeWeb,
        reason: parsed.data.reason,
        sessionId: parsed.data.sessionId,
        conversationId: parsed.data.conversationId
      });
      if (chatStore.isAvailable() && parsed.data.conversationId) {
        await chatStore
          .updateFeedback(userIdFor(user.sub), parsed.data.conversationId, parsed.data.messageId, parsed.data.feedback, parsed.data.reason)
          .catch((error: unknown) => console.warn("Chat feedback persistence skipped", { type: error instanceof Error ? error.name : "unknown" }));
      }
      return { status: 200, headers, jsonBody: { ok: true, feedback: parsed.data.feedback } };
    }

    if (config.CHAT_ENABLED !== "true") return { status: 503, headers, jsonBody: { error: "This demo is paused by its administrator." } };
    const authResult = await authenticate(request, config.GOOGLE_CLIENT_ID, headers);
    if ("response" in authResult) return authResult.response;
    const { user } = authResult;

    if (!request.headers.get("content-type")?.includes("application/json")) return { status: 415, headers, jsonBody: { error: "Send a JSON request." } };
    let raw: unknown;
    try { raw = await readBody(request); } catch {
      return { status: 400, headers, jsonBody: { error: "The request is missing, invalid, or too large. Shorten it or start a new chat." } };
    }
    const parsed = chatRequestSchema.safeParse(raw);
    if (!parsed.success) return { status: 400, headers, jsonBody: { error: "Enter a question of 1-2,000 characters and at most six recent messages." } };

    const uid = userIdFor(user.sub);
    const storeUser = { userId: uid, name: user.name };
    const conversationId = parsed.data.conversationId;
    let chatInput: ChatRequest = parsed.data;
    let persistConversation = false;

    if (chatStore.isAvailable() && conversationId) {
      try {
        const opened = await chatStore.ensureDirectConversation(storeUser, conversationId, parsed.data.question.slice(0, 60));
        // Group rooms have their own endpoints (mention lock, shared history); this route is for direct chats only.
        if (opened?.type === "group") return { status: 400, headers, jsonBody: { error: "Use the group room to ask Medeula in a group." } };
        const stored = await chatStore.listMessages(uid, conversationId, { limit: 20 });
        if (stored && stored.messages.length > 0) {
          const serverHistory = historyFromStoredMessages(stored.messages);
          if (serverHistory.length > 0) chatInput = { ...parsed.data, history: serverHistory };
        }
        await chatStore.appendMessage(storeUser, conversationId, {
          id: parsed.data.userMessageId ?? randomUUID(),
          role: "user",
          senderType: "user",
          senderId: uid,
          senderName: user.name,
          text: parsed.data.question,
          includeWeb: parsed.data.includeWeb,
          sections: [],
          status: "complete",
          createdAt: Date.now()
        });
        persistConversation = true;
      } catch (error) {
        if (error instanceof ForbiddenConversationError) {
          return { status: 403, headers, jsonBody: { error: error.message } };
        }
        console.warn("Chat store pre-write skipped", { type: error instanceof Error ? error.name : "unknown" });
      }
    }

    const reservation = dependencies.reserveRequest(user.sub);
    if (!reservation) return { status: 429, headers: { ...headers, "Retry-After": "60" }, jsonBody: { error: "This small demo is busy. Please wait a minute and try again." } };
    let released = false;
    const release = () => { if (!released) { released = true; reservation(); } };
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(190000)]);
    const encoder = new TextEncoder();
    const startedAt = Date.now();
    const metrics: ChatMetrics = { bookHits: 0, inputTokens: 0, outputTokens: 0 };
    let hadError = false;
    let cancelled = false;
    let firstTokenAt: number | undefined;
    let answerChars = 0;
    let webHits = 0;
    const errorSections = new Set<string>();
    let streamedSections: AnswerSection[] = [];
    const body = new ReadableStream<Uint8Array>({
      async start(output) {
        const emit = (event: ChatEvent) => {
          streamedSections = applyChatEventToSections(streamedSections, event);
          if (event.type === "error") { hadError = true; errorSections.add(event.section); }
          if (event.type === "delta") { firstTokenAt ??= Date.now(); answerChars += event.text.length; }
          if (event.type === "sources" && event.section !== "books") webHits = event.sources.filter((source) => source.kind === "web").length;
          if (!signal.aborted) output.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };
        try {
          await dependencies.runChat(chatInput, emit, signal, (update) => {
            if (typeof update.bookHits === "number") metrics.bookHits = update.bookHits;
            if (typeof update.inputTokens === "number") metrics.inputTokens = update.inputTokens;
            if (typeof update.outputTokens === "number") metrics.outputTokens = update.outputTokens;
          });
        } catch (error) {
          hadError = true;
          if (!signal.aborted) {
            console.error("Chat stream failed", { type: error instanceof Error ? error.name : "unknown" });
            emit({ type: "error", section: chatInput.includeWeb && chatInput.answerFormat === "combined" ? "combined" : "books", message: "The connection ended before the answer finished. Please retry." });
          }
        } finally {
          release();
          if (persistConversation && conversationId) {
            const finalStatus: CloudMessage["status"] = signal.aborted ? "stopped" : hadError ? "error" : "complete";
            const finalSections: AnswerSection[] = streamedSections.map((section) =>
              section.status === "loading" ? { ...section, status: finalStatus } : section
            );
            await chatStore
              .appendMessage(storeUser, conversationId, {
                id: parsed.data.messageId ?? randomUUID(),
                role: "assistant",
                senderType: "assistant",
                senderId: "medeula",
                senderName: "Medeula",
                text: "",
                includeWeb: parsed.data.includeWeb,
                sections: finalSections,
                status: finalStatus,
                createdAt: Date.now()
              })
              .catch((error: unknown) => console.warn("Chat assistant persistence skipped", { type: error instanceof Error ? error.name : "unknown" }));
          }
          await recordAnalytics({
            userSub: user.sub,
            userEmail: user.email,
            includeWeb: parsed.data.includeWeb,
            questionLength: parsed.data.question.length,
            historyCount: chatInput.history.length,
            status: signal.aborted ? "aborted" : hadError ? "error" : "complete",
            durationMs: Date.now() - startedAt,
            bookHits: metrics.bookHits,
            inputTokens: metrics.inputTokens,
            outputTokens: metrics.outputTokens,
            messageId: parsed.data.messageId,
            sessionId: parsed.data.sessionId,
            conversationId: parsed.data.conversationId,
            webHits,
            answerChars,
            timeToFirstTokenMs: firstTokenAt === undefined ? undefined : firstTokenAt - startedAt,
            noEvidence: metrics.bookHits === 0 && webHits === 0 && !errorSections.has("books") && !errorSections.has("combined") && !signal.aborted,
            errorSections: [...errorSections].sort().join(","),
            deployment: process.env.AZURE_OPENAI_CHAT_DEPLOYMENT
          });
          if (!cancelled) output.close();
        }
      },
      cancel() { cancelled = true; controller.abort(); release(); }
    });
    return { headers: { ...headers, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" }, body };
  }
  return {
    chat: (request: HttpRequest) => handle(request, "chat"),
    health: (request: HttpRequest) => handle(request, "health"),
    feedback: (request: HttpRequest) => handle(request, "feedback"),
    profile: (request: HttpRequest) => handle(request, "profile"),
    track: (request: HttpRequest) => handle(request, "track"),
    verification: (request: HttpRequest) => handle(request, "verification"),
    conversations: (request: HttpRequest) => handle(request, "conversations"),
    conversationMessages: (request: HttpRequest) => handle(request, "conversationMessages"),
    rooms: (request: HttpRequest) => handle(request, "rooms"),
    roomMembers: (request: HttpRequest) => handle(request, "roomMembers"),
    roomBlocks: (request: HttpRequest) => handle(request, "roomBlocks"),
    roomInvites: (request: HttpRequest) => handle(request, "roomInvites"),
    roomMessages: (request: HttpRequest) => handle(request, "roomMessages"),
    roomAsk: (request: HttpRequest) => handle(request, "roomAsk"),
    realtimeNegotiate: (request: HttpRequest) => handle(request, "realtimeNegotiate")
  };
}
