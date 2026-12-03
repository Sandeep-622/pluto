import { z } from "zod";
import { feedbackReasonSchema, feedbackValueSchema, sectionStateSchema, type ChatRequest } from "./contract";

export const messageSchema = z.object({
  id: z.string(), role: z.enum(["user", "assistant"]), text: z.string().max(100000),
  includeWeb: z.boolean(), sections: z.array(sectionStateSchema).max(2),
  status: z.enum(["loading", "complete", "error", "stopped"]),
  feedback: feedbackValueSchema.optional(),
  feedbackReason: feedbackReasonSchema.optional()
});
export type Message = z.infer<typeof messageSchema>;
const conversationSchema = z.object({
  id: z.string(), title: z.string().max(100), updatedAt: z.number(), messages: z.array(messageSchema).max(100)
});
export type Conversation = z.infer<typeof conversationSchema>;
export const historySchema = z.object({ version: z.literal(1), conversations: z.array(conversationSchema).max(30) });
export const historyKey = "pluto-chats-v1";
const encryptedEnvelopeSchema = z.object({ v: z.literal(2), iv: z.string(), data: z.string() });

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let cachedCrypto: { seed: string; storageKey: string; key: CryptoKey } | null = null;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function sha256(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", encoder.encode(text));
}

async function getUserCrypto(seed: string): Promise<{ storageKey: string; key: CryptoKey }> {
  if (cachedCrypto?.seed === seed) return cachedCrypto;
  const [idDigest, keyDigest] = await Promise.all([
    sha256(`medeula-sub:${seed}`),
    sha256(`medeula-chat-v2:${seed}`)
  ]);
  const subHash = Array.from(new Uint8Array(idDigest).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
  const key = await crypto.subtle.importKey("raw", keyDigest, "AES-GCM", false, ["encrypt", "decrypt"]);
  cachedCrypto = { seed, storageKey: `pluto-chats-v2:${subHash}`, key };
  return cachedCrypto;
}

export async function userHistoryKey(seed: string): Promise<string> {
  return (await getUserCrypto(seed)).storageKey;
}

export async function loadUserHistory(seed: string): Promise<Conversation[]> {
  try { localStorage.removeItem(historyKey); } catch { /* ignore */ }
  const { storageKey, key } = await getUserCrypto(seed);
  const saved = localStorage.getItem(storageKey);
  if (!saved) return [];
  const envelope = encryptedEnvelopeSchema.parse(JSON.parse(saved));
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(envelope.iv) },
    key,
    fromBase64(envelope.data)
  );
  return restoreHistory(decoder.decode(decrypted));
}

export async function saveUserHistory(seed: string, conversations: Conversation[], isCurrent?: () => boolean): Promise<void> {
  const { storageKey, key } = await getUserCrypto(seed);
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify({ version: 1, conversations }))
  );
  if (isCurrent && !isCurrent()) return;
  try { localStorage.removeItem(historyKey); } catch { /* ignore */ }
  localStorage.setItem(storageKey, JSON.stringify({ v: 2, iv: toBase64(iv), data: toBase64(new Uint8Array(encrypted)) }));
}

export async function clearUserHistory(seed: string): Promise<void> {
  try { localStorage.removeItem(historyKey); } catch { /* ignore */ }
  const { storageKey } = await getUserCrypto(seed);
  localStorage.removeItem(storageKey);
}

export function restoreHistory(value: string): Conversation[] {
  const data = historySchema.parse(JSON.parse(value));
  return data.conversations.map((conversation) => ({
    ...conversation,
    messages: conversation.messages.map((message) => ({
      ...message,
      status: message.status === "loading" ? "stopped" : message.status,
      sections: message.sections.map((section) => ({ ...section, status: section.status === "loading" ? "stopped" : section.status }))
    }))
  }));
}

export function requestHistory(messages: Message[]): ChatRequest["history"] {
  const start = messages.map((message, index) => message.role === "user" ? index : -1).filter((index) => index >= 0).slice(-3)[0];
  if (start === undefined) return [];
  const turns = messages.slice(start).flatMap((message): ChatRequest["history"] => {
    if (message.role === "user") return [{ role: "user", content: message.text.slice(0, 2000), includeWeb: message.includeWeb }];
    const books = message.sections.find((section) => section.kind === "books" && section.status === "complete" && !section.notice && section.sources.length > 0);
    if ((message.status !== "complete" && message.status !== "error") || !books) return [];
    // includeWeb describes this history content: only the book section is forwarded, even for combined answers.
    return [{ role: "assistant", content: books.text.slice(0, 4000), includeWeb: false }];
  }).slice(-6);
  while (turns[0]?.role === "assistant" || new TextEncoder().encode(JSON.stringify(turns)).length > 50000) turns.shift();
  return turns;
}
