import type { HttpHandler } from "@azure/functions";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { originHeaders, type createHandlers } from "../../../apps/api/src/http";
import type { CaseServices } from "../../../apps/api/src/server/case-service";
import { defaultChatStore } from "../../../apps/api/src/server/chat-store";
import { createRealtimeService } from "../../../apps/api/src/server/realtime";
import { cloudMessageSchema, type CloudMessage } from "../../../packages/shared/src/contract";
import { answerText, booksOnly, demoReleaseId, simulatedMembers, sourcesFor, topicFor, visualsFor } from "./content";
import { bookFigure, webImage } from "./images";

type HandlerDependencies = NonNullable<Parameters<typeof createHandlers>[0]>;
type RunChat = HandlerDependencies["runChat"];

const answerMs = 9000;
// The local Functions host does not report a closed connection, so a stopped answer still runs to its end.
const slowAnswerMs = 30_000;
const replyDelayMs = 3000;
const documentStepMs = 2500;
const replies = [
  "Good point. I was reading about that this morning.",
  "Thanks for sharing. Can you add an example for the group?",
  "I agree. Let's discuss it when we meet.",
  "That helps. I will add it to our summary.",
  "Could we ask @medeula to compare the options?"
];

const runChat: RunChat = async (request, emit, signal, onMetrics) => {
  const question = request.question.replace(/^\[Group study room [\s\S]*?\]: /, "").trim();
  const command = question.toLowerCase();
  if (command === "fail") throw new Error("Simulated provider failure");
  const topic = topicFor(question);
  const combined = request.includeWeb && request.answerFormat === "combined";
  await delay(700, undefined, { signal });
  if (request.includeWeb && !combined) {
    emit({ type: "start", section: "web" });
    emit({ type: "delta", section: "web", text: `Sample web finding about ${topic.title.toLowerCase()}. [W1]` });
    emit({ type: "sources", section: "web", sources: sourcesFor(topic, true).filter((source) => source.kind === "web") });
    emit({ type: "section-done", section: "web" });
  }
  const section = combined ? "combined" : "books";
  const text = combined ? answerText(topic) : booksOnly(answerText(topic));
  const pieces = text.match(/\s*\S{1,4}/g) ?? [text];
  const duration = command === "slow" ? slowAnswerMs : answerMs;
  emit({ type: "start", section });
  const started = Date.now();
  for (const [index, piece] of pieces.entries()) {
    const wait = started + (index * duration) / pieces.length - Date.now();
    if (wait > 0) await delay(wait, undefined, { signal });
    signal.throwIfAborted();
    emit({ type: "delta", section, text: piece });
  }
  onMetrics?.({ bookHits: 2, inputTokens: 900, outputTokens: pieces.length });
  emit({ type: "sources", section, sources: sourcesFor(topic, combined), ...visualsFor(topic, combined) });
  emit({ type: "section-done", section });
  emit({ type: "done" });
};

function slowDocuments(services: CaseServices): CaseServices {
  const polled = new Set<string>();
  return {
    ...services,
    // The service waits two seconds after an unfinished poll, which keeps the "reading" state visible.
    pollOcr: async (...args) => {
      const id = args[1].id;
      if (polled.delete(id)) return services.pollOcr(...args);
      polled.add(id);
      return undefined;
    },
    model: async (...args) => { await delay(documentStepMs, undefined, { signal: args[2] }); return services.model(...args); },
    web: async (...args) => { await delay(documentStepMs); return services.web(...args); }
  };
}

export function createDemoMode(nativeFetch: typeof fetch) {
  const connection = process.env.PLUTO_DEMO_REALTIME;
  const endpoint = /Endpoint=([^;]+)/.exec(connection ?? "")?.[1];
  if (!connection || !endpoint || !["localhost", "127.0.0.1"].includes(new URL(endpoint).hostname)) throw new Error("Demo mode needs its local realtime server.");
  const loopbackFetch: typeof fetch = (input, init) => String(input).startsWith(`${endpoint}/`)
    ? nativeFetch(input, init)
    : Promise.reject(new Error("External provider calls are forbidden in demo mode."));
  const realtime = createRealtimeService(() => connection, () => "medeula", loopbackFetch);
  let nextReply = 0;

  async function reply(roomId: string, message: CloudMessage) {
    await delay(replyDelayMs);
    const roster = await defaultChatStore.listRoomMembers(message.senderId, roomId) ?? [];
    const available = roster.filter((member) => simulatedMembers.has(member.userId));
    if (!available.length) return;
    const turn = nextReply++;
    const member = available.find((item) => message.mentions?.includes(item.userId)) ?? available[turn % available.length];
    const mention = turn % 2 === 0 && message.senderName;
    const line = message.calc ? "Thanks for opening this. I will check the inputs." : replies[turn % replies.length];
    const saved = await defaultChatStore.appendMessage({ userId: member.userId, name: member.displayName }, roomId, {
      id: randomUUID(), role: "user", senderType: "user", senderId: member.userId, senderName: member.displayName,
      text: mention ? `@${message.senderName} ${line}` : line, includeWeb: true, sections: [], status: "complete",
      mentions: mention ? [message.senderId] : undefined, createdAt: Date.now()
    });
    await realtime.publishRoomEvent(roomId, { type: "message.created", roomId, message: saved });
  }

  return {
    realtime,
    slowDocuments,
    dependencies: {
      realtime, runChat,
      reserveRequest: () => () => undefined,
      reserveRoomBotQuota: () => ({ allowed: true }),
      getBookAsset: async (request) => request.releaseId === demoReleaseId ? bookFigure(request.id, request.variant) : undefined
    } satisfies Partial<HandlerDependencies>,
    withReplies: (handler: ReturnType<typeof createHandlers>["roomMessages"]): typeof handler => async (request) => {
      const response = await handler(request);
      const body: unknown = response.jsonBody;
      if (request.method !== "POST" || response.status !== 200 || !body || typeof body !== "object" || !("message" in body)) return response;
      const message = cloudMessageSchema.parse(body.message);
      // A question to Medeula gets the bot's answer instead, so the two never overlap.
      const asksMedeula = "shouldInvokeBot" in body && body.shouldInvokeBot === true;
      // A message to someone on the other phone is left for them to answer.
      const forOtherPhone = message.mentions?.some((userId) => userId !== message.senderId && !simulatedMembers.has(userId));
      if (!asksMedeula && !forOtherPhone) {
        void reply(request.params.id, message).catch((error: unknown) => console.warn("Demo reply skipped", error));
      }
      return response;
    },
    images: (async (request) => {
      const result = originHeaders(request);
      if ("response" in result) return result.response;
      const image = await webImage(request.params.name);
      if (!image) return { status: 404, headers: result.headers };
      return { status: 200, headers: { ...result.headers, "Content-Type": "image/png" }, body: image };
    }) satisfies HttpHandler
  };
}
