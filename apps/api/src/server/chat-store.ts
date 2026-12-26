import { TableClient, TableServiceClient } from "@azure/data-tables";
import { BlobServiceClient, type ContainerClient } from "@azure/storage-blob";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  roomCalcSchema,
  caseReferenceSchema,
  maxMentionsPerMessage,
  type RoomCalc,
  type AnswerSection,
  type CloudMessage,
  type ConversationRole,
  type ConversationSummary,
  type ConversationType,
  type FeedbackReason,
  type FeedbackValue,
  type ImportConversationInput,
  type RoomBlock,
  type RoomMember,
  type SenderType
} from "../../../../packages/shared/src/contract";

export type StoreUser = {
  userId: string;
  name?: string;
  picture?: string;
};

export type ListMessagesOptions = {
  before?: string;
  after?: string;
  limit?: number;
};

export type AppendMessageInput = {
  id: string;
  role: "user" | "assistant";
  senderType: SenderType;
  senderId: string;
  senderName?: string;
  text: string;
  includeWeb: boolean;
  sections: AnswerSection[];
  status: CloudMessage["status"];
  feedback?: FeedbackValue;
  feedbackReason?: FeedbackReason;
  /** Study group messages: the member IDs this message mentions. The caller checks they are current members. */
  mentions?: string[];
  /** Study group calculators: the tool and its shared inputs. */
  calc?: RoomCalc;
  caseReference?: CloudMessage["caseReference"];
  createdAt?: number;
};

export type UpdateMessagePatch = Partial<
  Pick<CloudMessage, "text" | "sections" | "status" | "feedback" | "feedbackReason">
>;

export class ForbiddenConversationError extends Error {
  constructor(message = "You do not have access to this conversation.") {
    super(message);
    this.name = "ForbiddenConversationError";
  }
}

export interface ChatStore {
  isAvailable(): boolean;
  listConversations(userId: string, limit?: number): Promise<ConversationSummary[]>;
  assertMember(userId: string, conversationId: string): Promise<ConversationSummary | undefined>;
  ensureDirectConversation(
    user: StoreUser,
    conversationId: string,
    title: string,
    now?: number
  ): Promise<ConversationSummary>;
  listMessages(
    userId: string,
    conversationId: string,
    options?: ListMessagesOptions
  ): Promise<{ messages: CloudMessage[]; nextCursor?: string; deletedCaseIds?: string[] } | undefined>;
  deleteCaseReferences?(conversationId: string, caseId: string): Promise<void>;
  appendMessage(
    user: StoreUser,
    conversationId: string,
    message: AppendMessageInput
  ): Promise<CloudMessage>;
  updateMessage(conversationId: string, seq: string, patch: UpdateMessagePatch): Promise<void>;
  /** Saves new inputs for a group calculator message. Null when the message is missing or is not a calculator. */
  updateRoomCalc(conversationId: string, seq: string, messageId: string, calc: Pick<RoomCalc, "state" | "result" | "updatedBy">): Promise<CloudMessage | null>;
  /** Deletes a group calculator. Only the member who opened it, or the owner, may delete it. */
  deleteRoomCalc(conversationId: string, seq: string, messageId: string, userId: string, isOwner: boolean): Promise<"deleted" | "forbidden" | "missing">;
  updateFeedback(
    userId: string,
    conversationId: string,
    messageId: string,
    feedback: FeedbackValue,
    reason?: FeedbackReason
  ): Promise<boolean>;
  renameConversation(
    userId: string,
    conversationId: string,
    title: string
  ): Promise<ConversationSummary | undefined>;
  deleteConversation(userId: string, conversationId: string): Promise<boolean>;
  importConversations(
    user: StoreUser,
    conversations: ImportConversationInput[]
  ): Promise<{ imported: number }>;
  createGroupRoom(user: StoreUser, title: string, now?: number): Promise<ConversationSummary>;
  listRoomMembers(userId: string, conversationId: string): Promise<RoomMember[] | undefined>;
  createRoomInvite(
    userId: string,
    conversationId: string,
    ttlMs?: number
  ): Promise<{ code: string; expiresAt: number } | undefined>;
  joinRoomByInvite(
    user: StoreUser,
    code: string,
    now?: number
  ): Promise<{ conversation: ConversationSummary; alreadyMember: boolean } | { error: string; status: number }>;
  removeRoomMember(
    actorUserId: string,
    conversationId: string,
    targetUserId: string
  ): Promise<{ ok: true } | { ok: false; error: string; status: number }>;
  listRoomBlocks(
    actorUserId: string,
    conversationId: string
  ): Promise<{ ok: true; blocks: RoomBlock[] } | { ok: false; error: string; status: number }>;
  unblockRoomMember(
    actorUserId: string,
    conversationId: string,
    targetUserId: string
  ): Promise<{ ok: true } | { ok: false; error: string; status: number }>;
  tryAcquireBotLock(conversationId: string, lockMs?: number, now?: number): Promise<string | undefined>;
  releaseBotLock(conversationId: string, lockId: string): Promise<void>;
  purgeExpired(now?: number): Promise<{ conversationsPurged: number; messagesPurged: number; invitesPurged: number }>;
}

export type ChatStoreOptions = {
  /** Retention window for stored conversations and messages in milliseconds. Defaults to 15 days. */
  ttlMs?: number;
  /** Clock used for expiry checks. Defaults to Date.now. */
  now?: () => number;
};

type ConversationMetaRow = {
  partitionKey: string;
  rowKey: string;
  etag?: string;
  type: ConversationType;
  title: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  memberCount: number;
  botLockId?: string;
  botBusyUntil?: number;
};

type RoomMemberRow = {
  partitionKey: string;
  rowKey: string;
  userId: string;
  displayName: string;
  picture?: string;
  role: ConversationRole;
  joinedAt: number;
};

/** One row per person the owner removed. The partition is the room, so purging the room removes its blocks too. */
type RoomBlockRow = {
  partitionKey: string;
  rowKey: string;
  userId: string;
  displayName: string;
  blockedBy: string;
  blockedAt: number;
};

type RoomInviteRow = {
  partitionKey: string;
  rowKey: string;
  conversationId: string;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
  revoked?: boolean;
};

type UserConversationRow = {
  partitionKey: string;
  rowKey: string;
  conversationId: string;
  type: ConversationType;
  title: string;
  role: ConversationRole;
  createdAt: number;
  updatedAt: number;
  lastPreview?: string;
  memberCount: number;
};

type MessageRow = {
  partitionKey: string;
  rowKey: string;
  id: string;
  role: "user" | "assistant";
  senderType: SenderType;
  senderId: string;
  senderName?: string;
  text: string;
  includeWeb: boolean;
  sectionsJson?: string;
  blobRef?: string;
  mentionsJson?: string;
  calcJson?: string;
  caseReferenceJson?: string;
  status: CloudMessage["status"];
  feedback?: FeedbackValue;
  feedbackReason?: FeedbackReason;
  createdAt: number;
};

type BlobPayload = {
  text: string;
  sections: AnswerSection[];
};

const TABLES = {
  conversations: "plutoconversations",
  userConversations: "plutouserconversations",
  messages: "plutomessages",
  roomMembers: "plutoroommembers",
  roomBlocks: "plutoroomblocks",
  invites: "plutoinvites"
} as const;

const BLOB_CONTAINER = "pluto-chat-blobs";
const META_ROW_KEY = "meta";
const CASE_GUARD_PREFIX = "case:";
const INVITE_ROW_KEY = "invite";
const INLINE_BYTE_LIMIT = 30_000;
const MAX_ROOM_MEMBERS = 25;
const DEFAULT_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DEFAULT_CHAT_TTL_DAYS = 15;
export const DEFAULT_CHAT_TTL_MS = DEFAULT_CHAT_TTL_DAYS * 24 * 60 * 60 * 1000;
// Must outlive the longest bot request (190 s timeout in http.ts) or a second answer could start while one is streaming.
export const BOT_LOCK_MS = 200_000;
// A retried send reuses its message id; only this recent window is searched so the check stays cheap.
const DEDUPE_WINDOW_MS = 5 * 60_000;

function resolveChatTtlMs(override?: number): number {
  if (override !== undefined) return Math.max(0, override);
  const raw = process.env.CHAT_TTL_DAYS?.trim();
  if (!raw) return DEFAULT_CHAT_TTL_MS;
  const days = Number.parseInt(raw, 10);
  return Number.isFinite(days) && days > 0 ? days * 24 * 60 * 60 * 1000 : DEFAULT_CHAT_TTL_MS;
}

function isExpired(timestamp: number | undefined, currentNow: number, ttlMs: number): boolean {
  const ts = Number(timestamp) || 0;
  return ttlMs > 0 && ts > 0 && currentNow - ts > ttlMs;
}

function hashInviteCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export interface TableLike {
  getEntity<T extends object>(partitionKey: string, rowKey: string): Promise<T>;
  createEntity?(entity: { partitionKey: string; rowKey: string } & Record<string, unknown>): Promise<unknown>;
  upsertEntity(entity: { partitionKey: string; rowKey: string } & Record<string, unknown>, mode?: "Merge" | "Replace"): Promise<unknown>;
  updateEntity?(entity: { partitionKey: string; rowKey: string } & Record<string, unknown>, mode?: "Merge" | "Replace", options?: { etag?: string }): Promise<unknown>;
  submitTransaction?(actions: Parameters<TableClient["submitTransaction"]>[0]): Promise<unknown>;
  deleteEntity(partitionKey: string, rowKey: string): Promise<unknown>;
  listEntities<T extends object>(options?: { queryOptions?: { filter?: string } }): AsyncIterable<T>;
}

export interface BlobContainerLike {
  uploadJson(name: string, payload: string): Promise<void>;
  downloadJson(name: string): Promise<string | undefined>;
  deleteBlob(name: string): Promise<void>;
}

export interface StorageProvider {
  isConfigured(): boolean;
  openTable(name: string): Promise<TableLike | undefined>;
  openBlobContainer(): Promise<BlobContainerLike | undefined>;
}

const tableReady = new Map<string, Promise<void>>();
const containerReady = new Map<string, Promise<ContainerClient>>();

function connectionString(): string | undefined {
  return (
    process.env.CHAT_STORAGE_CONNECTION_STRING?.trim() ||
    process.env.ANALYTICS_STORAGE_CONNECTION_STRING?.trim() ||
    process.env.AzureWebJobsStorage?.trim() ||
    undefined
  );
}

function isInsecure(conn: string): boolean {
  return conn.includes("http://") || /(?:^|;)DefaultEndpointsProtocol=http(?:;|$)/i.test(conn);
}

function statusOf(error: unknown): number | undefined {
  return typeof error === "object" && error && "statusCode" in error && typeof error.statusCode === "number"
    ? error.statusCode
    : undefined;
}

function safeKey(value: string): string {
  return value.replace(/[\\/#?\u0000-\u001f\u007f-\u009f]/g, "_");
}

function escapeOData(value: string): string {
  return value.replace(/'/g, "''");
}

function clean<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

let seqCounter = 0;
export function buildMessageSeq(createdAt: number, messageId: string): string {
  seqCounter = (seqCounter + 1) % 10_000;
  const ts = String(Math.max(0, Math.floor(createdAt))).padStart(13, "0");
  const count = String(seqCounter).padStart(4, "0");
  return `${ts}_${count}_${safeKey(messageId).slice(0, 64)}`;
}

async function streamToString(stream: NodeJS.ReadableStream | undefined): Promise<string> {
  if (!stream) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function createDefaultStorageProvider(): StorageProvider {
  return {
    isConfigured: () => Boolean(connectionString()),
    async openTable(name: string): Promise<TableLike | undefined> {
      const conn = connectionString();
      if (!conn) return undefined;
      const cacheKey = `${conn}::${name}`;
      let pending = tableReady.get(cacheKey);
      if (!pending) {
        const service = TableServiceClient.fromConnectionString(conn, {
          allowInsecureConnection: isInsecure(conn)
        });
        pending = service.createTable(name).catch((error: unknown) => {
          if (statusOf(error) !== 409) throw error;
        });
        tableReady.set(cacheKey, pending);
      }
      try {
        await pending;
      } catch (error) {
        tableReady.delete(cacheKey);
        throw error;
      }
      return TableClient.fromConnectionString(conn, name, {
        allowInsecureConnection: isInsecure(conn)
      }) as unknown as TableLike;
    },
    async openBlobContainer(): Promise<BlobContainerLike | undefined> {
      const conn = connectionString();
      if (!conn) return undefined;
      const cacheKey = `${conn}::${BLOB_CONTAINER}`;
      let pending = containerReady.get(cacheKey);
      if (!pending) {
        const service = BlobServiceClient.fromConnectionString(conn);
        const container = service.getContainerClient(BLOB_CONTAINER);
        pending = container.createIfNotExists().then(() => container);
        containerReady.set(cacheKey, pending);
      }
      let container: ContainerClient;
      try {
        container = await pending;
      } catch (error) {
        containerReady.delete(cacheKey);
        throw error;
      }
      return {
        async uploadJson(name: string, payload: string) {
          const client = container.getBlockBlobClient(name);
          const buffer = Buffer.from(payload, "utf8");
          await client.uploadData(buffer, {
            blobHTTPHeaders: { blobContentType: "application/json; charset=utf-8" }
          });
        },
        async downloadJson(name: string) {
          const client = container.getBlockBlobClient(name);
          try {
            const response = await client.download();
            return await streamToString(response.readableStreamBody);
          } catch (error) {
            if (statusOf(error) === 404) return undefined;
            throw error;
          }
        },
        async deleteBlob(name: string) {
          const client = container.getBlockBlobClient(name);
          await client.deleteIfExists();
        }
      };
    }
  };
}

async function findEntity<T extends object>(
  table: TableLike,
  partitionKey: string,
  rowKey: string
): Promise<T | undefined> {
  try {
    return await table.getEntity<T>(partitionKey, rowKey);
  } catch (error) {
    if (statusOf(error) === 404) return undefined;
    throw error;
  }
}

/**
 * Merges into a row that must already exist. A Merge upsert on a missing row would create it, which resurrects
 * conversations for members who just left or were removed, so never use upsert for fan-out updates.
 */
async function updateIfExists(table: TableLike, entity: { partitionKey: string; rowKey: string } & Record<string, unknown>): Promise<void> {
  if (table.updateEntity) {
    try {
      await table.updateEntity(entity, "Merge");
    } catch (error) {
      if (statusOf(error) !== 404) throw error;
    }
    return;
  }
  if (await findEntity(table, entity.partitionKey, entity.rowKey)) await table.upsertEntity(entity, "Merge");
}

function toSummary(row: UserConversationRow): ConversationSummary {
  return {
    id: row.conversationId || row.rowKey,
    type: row.type === "group" ? "group" : "direct",
    title: row.title,
    role: row.role === "member" ? "member" : "owner",
    createdAt: Number(row.createdAt) || 0,
    updatedAt: Number(row.updatedAt) || 0,
    lastPreview: row.lastPreview,
    memberCount: Number(row.memberCount) || 1
  };
}

function previewText(text: string, sections: AnswerSection[]): string {
  const source = text.trim() || sections.map((section) => section.text.trim()).find(Boolean) || "";
  return source.replace(/\s+/g, " ").slice(0, 140);
}

export function createAzureStorageChatStore(
  provider: StorageProvider = createDefaultStorageProvider(),
  options: ChatStoreOptions = {}
): ChatStore {
  const ttlMs = resolveChatTtlMs(options.ttlMs);
  const getNow = options.now ?? (() => Date.now());
  type CaseGuard = { partitionKey: string; rowKey: string; deleted: boolean; etag?: string };
  async function caseGuard(table: TableLike, conversationId: string, caseId: string, deleted: boolean): Promise<CaseGuard> {
    if (!table.createEntity || !table.updateEntity || !table.submitTransaction) throw new Error("Atomic case-card storage is unavailable.");
    const key = { partitionKey: safeKey(conversationId), rowKey: `${CASE_GUARD_PREFIX}${caseId}` };
    try { await table.createEntity({ ...key, deleted }); }
    catch (error) { if (statusOf(error) !== 409) throw error; }
    for (let attempt = 0; attempt < 6; attempt++) {
      const current = await findEntity<CaseGuard>(table, key.partitionKey, key.rowKey);
      if (!current?.etag) throw new Error("Case-card storage did not provide concurrency protection.");
      if (!deleted || current.deleted) return current;
      try {
        await table.updateEntity({ ...key, deleted: true }, "Replace", { etag: current.etag });
        return { ...current, deleted: true };
      } catch (error) { if (statusOf(error) !== 412) throw error; }
    }
    throw new Error("Case-card deletion is waiting for concurrent writes.");
  }
  async function saveCaseCard(table: TableLike, row: MessageRow, caseId: string) {
    const guard = await caseGuard(table, row.partitionKey, caseId, false);
    if (guard.deleted) throw new Error("This case card has been deleted.");
    // The guard update and message write must commit together, or a late writer could undo deletion.
    await table.submitTransaction!([
      ["update", { partitionKey: guard.partitionKey, rowKey: guard.rowKey, deleted: false }, "Replace", { etag: guard.etag }],
      ["upsert", row, "Replace"]
    ]);
  }
  async function encodePayload(
    conversationId: string,
    seq: string,
    text: string,
    sections: AnswerSection[]
  ): Promise<{ text: string; sectionsJson?: string; blobRef?: string }> {
    const sectionsJson = JSON.stringify(sections);
    const textBytes = Buffer.byteLength(text, "utf8");
    const sectionsBytes = Buffer.byteLength(sectionsJson, "utf8");
    if (textBytes <= INLINE_BYTE_LIMIT && sectionsBytes <= INLINE_BYTE_LIMIT) {
      return { text, sectionsJson };
    }
    const blobs = await provider.openBlobContainer();
    if (!blobs) {
      return { text: text.slice(0, INLINE_BYTE_LIMIT), sectionsJson: "[]" };
    }
    const blobRef = `${safeKey(conversationId)}/${safeKey(seq)}.json`;
    const payload: BlobPayload = { text, sections };
    await blobs.uploadJson(blobRef, JSON.stringify(payload));
    return { text: text.slice(0, 500), blobRef };
  }

  async function decodeMessage(row: MessageRow): Promise<CloudMessage> {
    let text = row.text ?? "";
    let sections: AnswerSection[] = [];
    if (row.blobRef) {
      const blobs = await provider.openBlobContainer();
      const raw = blobs ? await blobs.downloadJson(row.blobRef) : undefined;
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BlobPayload>;
        if (typeof parsed.text === "string") text = parsed.text;
        if (Array.isArray(parsed.sections)) sections = parsed.sections;
      }
    } else if (row.sectionsJson) {
      try {
        const parsed: unknown = JSON.parse(row.sectionsJson);
        if (Array.isArray(parsed)) sections = parsed as AnswerSection[];
      } catch {
        sections = [];
      }
    }
    return {
      id: row.id,
      seq: row.rowKey,
      role: row.role === "assistant" ? "assistant" : "user",
      senderType: row.senderType === "assistant" || row.senderType === "system" ? row.senderType : "user",
      senderId: row.senderId,
      senderName: row.senderName,
      text,
      includeWeb: Boolean(row.includeWeb),
      sections,
      status: row.status,
      feedback: row.feedback,
      feedbackReason: row.feedbackReason,
      mentions: parseMentions(row.mentionsJson),
      calc: parseCalc(row.calcJson),
      ...(row.caseReferenceJson ? { caseReference: caseReferenceSchema.parse(JSON.parse(row.caseReferenceJson)) } : {}),
      createdAt: Number(row.createdAt) || 0
    };
  }

  /** A stored calculator that does not parse is dropped rather than failing the whole message. */
  function parseCalc(json: string | undefined): RoomCalc | undefined {
    if (!json) return undefined;
    try { const parsed = roomCalcSchema.safeParse(JSON.parse(json)); return parsed.success ? parsed.data : undefined; } catch { return undefined; }
  }

  /** Older messages have no mentions. A stored list that does not parse is treated as no mentions rather than an error. */
  function parseMentions(json: string | undefined): string[] | undefined {
    if (!json) return undefined;
    try {
      const parsed: unknown = JSON.parse(json);
      if (!Array.isArray(parsed)) return undefined;
      const ids = parsed.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 100);
      return ids.length > 0 ? ids.slice(0, maxMentionsPerMessage) : undefined;
    } catch {
      return undefined;
    }
  }

  const ignoreMissing = (error: unknown) => {
    if (statusOf(error) !== 404) throw error;
  };

  /** Removes every message, blob, removed-member block and the meta row of a conversation. */
  async function purgeConversation(conversationId: string): Promise<void> {
    const pk = safeKey(conversationId);
    const msgTable = await provider.openTable(TABLES.messages);
    const blobs = await provider.openBlobContainer();
    if (msgTable) {
      const filter = `PartitionKey eq '${escapeOData(pk)}'`;
      for await (const row of msgTable.listEntities<MessageRow>({ queryOptions: { filter } })) {
        // Content-free fences survive chat cleanup so a delayed case-card writer cannot resurrect one.
        if (row.rowKey.startsWith(CASE_GUARD_PREFIX)) continue;
        if (row.blobRef && blobs) {
          await blobs.deleteBlob(row.blobRef).catch(() => undefined);
        }
        await msgTable.deleteEntity(pk, row.rowKey).catch(ignoreMissing);
      }
    }
    const blockTable = await provider.openTable(TABLES.roomBlocks);
    if (blockTable) {
      const filter = `PartitionKey eq '${escapeOData(pk)}'`;
      for await (const row of blockTable.listEntities<RoomBlockRow>({ queryOptions: { filter } })) {
        await blockTable.deleteEntity(pk, row.rowKey).catch(ignoreMissing);
      }
    }
    const convTable = await provider.openTable(TABLES.conversations);
    if (convTable) await convTable.deleteEntity(pk, META_ROW_KEY).catch(ignoreMissing);
  }

  /** Removes a conversation along with all room member rows and per-user sidebar entries. */
  async function purgeConversationCompletely(conversationId: string, ownerUserId?: string): Promise<void> {
    const pk = safeKey(conversationId);
    const membersTable = await provider.openTable(TABLES.roomMembers);
    const userConvTable = await provider.openTable(TABLES.userConversations);
    const memberUserIds = new Set<string>();
    if (ownerUserId) memberUserIds.add(ownerUserId);

    if (membersTable) {
      const filter = `PartitionKey eq '${escapeOData(pk)}'`;
      for await (const row of membersTable.listEntities<RoomMemberRow>({ queryOptions: { filter } })) {
        if (row.userId) memberUserIds.add(row.userId);
        await membersTable.deleteEntity(pk, row.rowKey).catch(ignoreMissing);
      }
    }
    if (userConvTable) {
      for (const uid of memberUserIds) {
        await userConvTable.deleteEntity(safeKey(uid), pk).catch(ignoreMissing);
      }
    }
    await purgeConversation(conversationId);
  }

  /** Lazily removes an expired conversation row (and its underlying data when safe). */
  async function expireUserConversation(userId: string, row: UserConversationRow, currentNow: number): Promise<void> {
    const conversationId = row.conversationId || row.rowKey;
    const pk = safeKey(conversationId);
    const userConvTable = await provider.openTable(TABLES.userConversations);
    if (row.type === "group") {
      const convTable = await provider.openTable(TABLES.conversations);
      const meta = convTable ? await findEntity<ConversationMetaRow>(convTable, pk, META_ROW_KEY) : undefined;
      if (!meta || isExpired(meta.updatedAt || meta.createdAt, currentNow, ttlMs)) {
        await purgeConversationCompletely(conversationId, meta?.createdBy ?? userId);
      } else if (userConvTable) {
        await userConvTable.deleteEntity(safeKey(userId), pk).catch(ignoreMissing);
      }
      return;
    }
    if (userConvTable) await userConvTable.deleteEntity(safeKey(userId), pk).catch(ignoreMissing);
    await purgeConversation(conversationId);
  }

  /**
   * The one way a member leaves a group (leaving, being removed, or deleting the group from their sidebar).
   * Removes both of their rows, hands ownership to the longest-standing member when the owner goes, refreshes the
   * member counts, and deletes the room once nobody is left.
   */
  async function detachMember(conversationId: string, targetUserId: string): Promise<void> {
    const pk = safeKey(conversationId);
    const targetKey = safeKey(targetUserId);
    const membersTable = await provider.openTable(TABLES.roomMembers);
    const userConvTable = await provider.openTable(TABLES.userConversations);
    const convTable = await provider.openTable(TABLES.conversations);
    if (membersTable) await membersTable.deleteEntity(pk, targetKey).catch(ignoreMissing);
    if (userConvTable) await userConvTable.deleteEntity(targetKey, pk).catch(ignoreMissing);
    if (!membersTable || !convTable || !userConvTable) return;

    const remaining: RoomMemberRow[] = [];
    const filter = `PartitionKey eq '${escapeOData(pk)}'`;
    for await (const row of membersTable.listEntities<RoomMemberRow>({ queryOptions: { filter } })) remaining.push(row);
    if (remaining.length === 0) {
      await purgeConversation(conversationId);
      return;
    }
    if (!remaining.some((member) => member.role === "owner")) {
      const successor = [...remaining].sort((a, b) => (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0))[0];
      await updateIfExists(membersTable, { partitionKey: pk, rowKey: safeKey(successor.userId), role: "owner" });
      await updateIfExists(userConvTable, { partitionKey: safeKey(successor.userId), rowKey: pk, role: "owner" });
    }
    await convTable.upsertEntity({ partitionKey: pk, rowKey: META_ROW_KEY, memberCount: remaining.length }, "Merge");
    await Promise.all(remaining.map((member) =>
      updateIfExists(userConvTable, { partitionKey: safeKey(member.userId), rowKey: pk, memberCount: remaining.length })
    ));
  }

  return {
    isAvailable: () => provider.isConfigured(),

    async listConversations(userId: string, limit = 50): Promise<ConversationSummary[]> {
      const table = await provider.openTable(TABLES.userConversations);
      if (!table) return [];
      const currentNow = getNow();
      const items: ConversationSummary[] = [];
      const expired: UserConversationRow[] = [];
      const filter = `PartitionKey eq '${escapeOData(safeKey(userId))}'`;
      for await (const entity of table.listEntities<UserConversationRow>({ queryOptions: { filter } })) {
        if (isExpired(entity.updatedAt || entity.createdAt, currentNow, ttlMs)) {
          expired.push(entity);
          continue;
        }
        items.push(toSummary(entity));
      }
      for (const row of expired) {
        await expireUserConversation(userId, row, currentNow).catch(() => undefined);
      }
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      return items.slice(0, Math.max(1, Math.min(limit, 100)));
    },

    async assertMember(userId: string, conversationId: string): Promise<ConversationSummary | undefined> {
      const table = await provider.openTable(TABLES.userConversations);
      if (!table) return undefined;
      const row = await findEntity<UserConversationRow>(table, safeKey(userId), safeKey(conversationId));
      if (!row) return undefined;
      const currentNow = getNow();
      if (isExpired(row.updatedAt || row.createdAt, currentNow, ttlMs)) {
        await expireUserConversation(userId, row, currentNow).catch(() => undefined);
        return undefined;
      }
      return toSummary(row);
    },

    async ensureDirectConversation(
      user: StoreUser,
      conversationId: string,
      title: string,
      now = getNow()
    ): Promise<ConversationSummary> {
      const convTable = await provider.openTable(TABLES.conversations);
      const userConvTable = await provider.openTable(TABLES.userConversations);
      if (!convTable || !userConvTable) {
        return {
          id: conversationId,
          type: "direct",
          title: title.slice(0, 100),
          role: "owner",
          createdAt: now,
          updatedAt: now,
          memberCount: 1
        };
      }
      const pk = safeKey(conversationId);
      const uid = safeKey(user.userId);
      const existingMember = await findEntity<UserConversationRow>(userConvTable, uid, pk);
      if (existingMember) {
        if (!isExpired(existingMember.updatedAt || existingMember.createdAt, now, ttlMs)) {
          return toSummary(existingMember);
        }
        await expireUserConversation(user.userId, existingMember, now).catch(() => undefined);
      }

      let existingMeta = await findEntity<ConversationMetaRow>(convTable, pk, META_ROW_KEY);
      if (existingMeta && isExpired(existingMeta.updatedAt || existingMeta.createdAt, now, ttlMs)) {
        await purgeConversationCompletely(conversationId, existingMeta.createdBy).catch(() => undefined);
        existingMeta = undefined;
      }
      // A group's id is never reusable as a direct chat, even by its creator (that would silently flip its type).
      if (existingMeta && (existingMeta.createdBy !== user.userId || existingMeta.type === "group")) {
        throw new ForbiddenConversationError();
      }

      const cleanTitle = title.trim().slice(0, 100) || "New conversation";
      const meta: ConversationMetaRow = {
        partitionKey: pk,
        rowKey: META_ROW_KEY,
        type: "direct",
        title: existingMeta?.title ?? cleanTitle,
        createdBy: user.userId,
        createdAt: existingMeta?.createdAt ?? now,
        updatedAt: now,
        memberCount: existingMeta?.memberCount ?? 1
      };
      await convTable.upsertEntity(clean(meta), "Merge");

      const membership: UserConversationRow = {
        partitionKey: uid,
        rowKey: pk,
        conversationId,
        type: "direct",
        title: meta.title,
        role: "owner",
        createdAt: meta.createdAt,
        updatedAt: now,
        memberCount: meta.memberCount
      };
      await userConvTable.upsertEntity(clean(membership), "Merge");
      return toSummary(membership);
    },

    async listMessages(
      userId: string,
      conversationId: string,
      options: ListMessagesOptions = {}
    ): Promise<{ messages: CloudMessage[]; nextCursor?: string; deletedCaseIds?: string[] } | undefined> {
      const member = await this.assertMember(userId, conversationId);
      if (!member) return undefined;
      const msgTable = await provider.openTable(TABLES.messages);
      if (!msgTable) return { messages: [] };

      const pk = safeKey(conversationId);
      const clauses = [`PartitionKey eq '${escapeOData(pk)}'`];
      if (options.before) clauses.push(`RowKey lt '${escapeOData(options.before)}'`);
      if (options.after) clauses.push(`RowKey gt '${escapeOData(options.after)}'`);
      const filter = clauses.join(" and ");

      const currentNow = getNow();
      const rows: MessageRow[] = [];
      const expiredRows: MessageRow[] = [];
      const deletedCaseIds: string[] = [];
      for await (const entity of msgTable.listEntities<MessageRow>({ queryOptions: { filter } })) {
        if (entity.rowKey.startsWith(CASE_GUARD_PREFIX)) {
          if ("deleted" in entity && entity.deleted === true) deletedCaseIds.push(entity.rowKey.slice(CASE_GUARD_PREFIX.length));
          continue;
        }
        if (isExpired(entity.createdAt, currentNow, ttlMs)) {
          expiredRows.push(entity);
          continue;
        }
        rows.push(entity);
      }
      if (expiredRows.length > 0) {
        const blobs = await provider.openBlobContainer();
        for (const row of expiredRows) {
          if (row.blobRef && blobs) {
            await blobs.deleteBlob(row.blobRef).catch(() => undefined);
          }
          await msgTable.deleteEntity(pk, row.rowKey).catch(ignoreMissing);
        }
      }
      rows.sort((a, b) => a.rowKey.localeCompare(b.rowKey));

      const limit = Math.max(1, Math.min(options.limit ?? 100, 200));
      let sliced = rows;
      let nextCursor: string | undefined;
      if (options.after) {
        if (rows.length > limit) {
          sliced = rows.slice(0, limit);
          nextCursor = sliced[sliced.length - 1]?.rowKey;
        }
      } else if (rows.length > limit) {
        sliced = rows.slice(rows.length - limit);
        nextCursor = sliced[0]?.rowKey;
      }

      const messages = await Promise.all(sliced.map((row) => decodeMessage(row)));
      return { messages: messages.filter((message) => !message.caseReference || !deletedCaseIds.includes(message.caseReference.id)),
        nextCursor, ...(deletedCaseIds.length ? { deletedCaseIds } : {}) };
    },

    async deleteCaseReferences(conversationId, caseId) {
      const table = await provider.openTable(TABLES.messages);
      if (!table) throw new Error("Case-card deletion storage is unavailable.");
      await caseGuard(table, conversationId, caseId, true);
      const pk = safeKey(conversationId);
      for await (const row of table.listEntities<MessageRow>({ queryOptions: { filter: `PartitionKey eq '${escapeOData(pk)}'` } })) {
        if (!row.caseReferenceJson || caseReferenceSchema.parse(JSON.parse(row.caseReferenceJson)).id !== caseId) continue;
        if (row.blobRef) {
          const blobs = await provider.openBlobContainer();
          if (!blobs) throw new Error("Case-card payload deletion storage is unavailable.");
          await blobs.deleteBlob(row.blobRef);
        }
        await table.deleteEntity(pk, row.rowKey).catch(ignoreMissing);
      }
    },

    async appendMessage(
      user: StoreUser,
      conversationId: string,
      message: AppendMessageInput
    ): Promise<CloudMessage> {
      const msgTable = await provider.openTable(TABLES.messages);
      const convTable = await provider.openTable(TABLES.conversations);
      const userConvTable = await provider.openTable(TABLES.userConversations);
      const createdAt = message.createdAt ?? getNow();
      const seq = buildMessageSeq(createdAt, message.id);

      if (msgTable) {
        // Idempotent on message id: a client retry must not store the message twice.
        const since = String(Math.max(0, Math.floor(createdAt - DEDUPE_WINDOW_MS))).padStart(13, "0");
        const duplicateFilter = `PartitionKey eq '${escapeOData(safeKey(conversationId))}' and RowKey gt '${since}' and id eq '${escapeOData(message.id)}'`;
        for await (const existing of msgTable.listEntities<MessageRow>({ queryOptions: { filter: duplicateFilter } })) {
          return decodeMessage(existing);
        }
        const encoded = await encodePayload(conversationId, seq, message.text, message.sections);
        const row: MessageRow = clean({
          partitionKey: safeKey(conversationId),
          rowKey: seq,
          id: message.id,
          role: message.role,
          senderType: message.senderType,
          senderId: message.senderId,
          senderName: message.senderName,
          text: encoded.text,
          includeWeb: message.includeWeb,
          sectionsJson: encoded.sectionsJson,
          blobRef: encoded.blobRef,
          mentionsJson: message.mentions?.length ? JSON.stringify(message.mentions) : undefined,
          calcJson: message.calc ? JSON.stringify(message.calc) : undefined,
          caseReferenceJson: message.caseReference ? JSON.stringify(caseReferenceSchema.parse(message.caseReference)) : undefined,
          status: message.status,
          feedback: message.feedback,
          feedbackReason: message.feedbackReason,
          createdAt
        });
        if (message.caseReference) await saveCaseCard(msgTable, row, message.caseReference.id);
        else await msgTable.upsertEntity(row, "Replace");
      }

      const preview = previewText(message.text, message.sections);
      const pk = safeKey(conversationId);
      let isGroup = false;
      if (convTable) {
        const meta = await findEntity<ConversationMetaRow>(convTable, pk, META_ROW_KEY);
        isGroup = meta?.type === "group";
        await convTable.upsertEntity(
          { partitionKey: pk, rowKey: META_ROW_KEY, updatedAt: createdAt },
          "Merge"
        );
      }
      if (userConvTable) {
        if (isGroup) {
          const membersTable = await provider.openTable(TABLES.roomMembers);
          if (membersTable) {
            const filter = `PartitionKey eq '${escapeOData(pk)}'`;
            const members: RoomMemberRow[] = [];
            for await (const member of membersTable.listEntities<RoomMemberRow>({ queryOptions: { filter } })) members.push(member);
            // Parallel and update-only: one slow write no longer delays the rest, and a member removed since the
            // list was read is not given their conversation back.
            const results = await Promise.allSettled(members.map((member) => updateIfExists(userConvTable, clean({
              partitionKey: safeKey(member.userId),
              rowKey: pk,
              updatedAt: createdAt,
              lastPreview: preview || undefined
            }))));
            const failed = results.find((result) => result.status === "rejected");
            if (failed && failed.status === "rejected") throw failed.reason;
          }
        } else {
          await updateIfExists(userConvTable, clean({
            partitionKey: safeKey(user.userId),
            rowKey: pk,
            updatedAt: createdAt,
            lastPreview: preview || undefined
          }));
        }
      }

      return {
        id: message.id,
        seq,
        role: message.role,
        senderType: message.senderType,
        senderId: message.senderId,
        senderName: message.senderName,
        text: message.text,
        includeWeb: message.includeWeb,
        sections: message.sections,
        status: message.status,
        feedback: message.feedback,
        feedbackReason: message.feedbackReason,
        mentions: message.mentions?.length ? message.mentions : undefined,
        calc: message.calc,
        caseReference: message.caseReference,
        createdAt
      };
    },

    async updateMessage(conversationId: string, seq: string, patch: UpdateMessagePatch): Promise<void> {
      const msgTable = await provider.openTable(TABLES.messages);
      if (!msgTable) return;
      const pk = safeKey(conversationId);
      const existing = await findEntity<MessageRow>(msgTable, pk, seq);
      if (!existing) return;

      const current = await decodeMessage(existing);
      const nextText = patch.text ?? current.text;
      const nextSections = patch.sections ?? current.sections;
      const encoded = await encodePayload(conversationId, seq, nextText, nextSections);
      const updated: MessageRow = clean({
        ...existing,
        text: encoded.text,
        sectionsJson: encoded.sectionsJson,
        blobRef: encoded.blobRef,
        status: patch.status ?? current.status,
        feedback: patch.feedback ?? current.feedback,
        feedbackReason: patch.feedbackReason ?? current.feedbackReason
      });
      if (current.caseReference) await saveCaseCard(msgTable, updated, current.caseReference.id);
      else await msgTable.upsertEntity(updated, "Replace");
    },

    async updateRoomCalc(conversationId: string, seq: string, messageId: string, calc: Pick<RoomCalc, "state" | "result" | "updatedBy">): Promise<CloudMessage | null> {
      const msgTable = await provider.openTable(TABLES.messages);
      if (!msgTable) return null;
      const existing = await findEntity<MessageRow>(msgTable, safeKey(conversationId), seq);
      if (!existing || existing.id !== messageId) return null;
      const current = parseCalc(existing.calcJson);
      if (!current) return null;
      const next: RoomCalc = { toolId: current.toolId, state: calc.state, result: calc.result, updatedBy: calc.updatedBy, updatedAt: Date.now() };
      const updated: MessageRow = { ...existing, calcJson: JSON.stringify(next) };
      await msgTable.upsertEntity(updated, "Replace");
      return decodeMessage(updated);
    },

    async deleteRoomCalc(conversationId: string, seq: string, messageId: string, userId: string, isOwner: boolean): Promise<"deleted" | "forbidden" | "missing"> {
      const msgTable = await provider.openTable(TABLES.messages);
      if (!msgTable) return "missing";
      const pk = safeKey(conversationId);
      const existing = await findEntity<MessageRow>(msgTable, pk, seq);
      if (!existing || existing.id !== messageId || !parseCalc(existing.calcJson)) return "missing";
      if (!isOwner && existing.senderId !== userId) return "forbidden";
      await msgTable.deleteEntity(pk, seq).catch(ignoreMissing);
      return "deleted";
    },

    async updateFeedback(
      userId: string,
      conversationId: string,
      messageId: string,
      feedback: FeedbackValue,
      reason?: FeedbackReason
    ): Promise<boolean> {
      const member = await this.assertMember(userId, conversationId);
      if (!member) return false;
      const msgTable = await provider.openTable(TABLES.messages);
      if (!msgTable) return false;
      const pk = safeKey(conversationId);
      const filter = `PartitionKey eq '${escapeOData(pk)}' and id eq '${escapeOData(messageId)}'`;
      for await (const row of msgTable.listEntities<MessageRow>({ queryOptions: { filter } })) {
        if (row.caseReferenceJson) {
          await saveCaseCard(msgTable, clean({ ...row, feedback, feedbackReason: reason }),
            caseReferenceSchema.parse(JSON.parse(row.caseReferenceJson)).id);
        } else await msgTable.upsertEntity(clean({
            partitionKey: pk,
            rowKey: row.rowKey,
            feedback,
            feedbackReason: reason
          }), "Merge");
        return true;
      }
      return false;
    },

    async renameConversation(
      userId: string,
      conversationId: string,
      title: string
    ): Promise<ConversationSummary | undefined> {
      const member = await this.assertMember(userId, conversationId);
      if (!member) return undefined;
      const convTable = await provider.openTable(TABLES.conversations);
      const userConvTable = await provider.openTable(TABLES.userConversations);
      const cleanTitle = title.trim().slice(0, 100);
      const now = getNow();
      if (convTable) {
        await convTable.upsertEntity(
          { partitionKey: safeKey(conversationId), rowKey: META_ROW_KEY, title: cleanTitle, updatedAt: now },
          "Merge"
        );
      }
      if (userConvTable) {
        await userConvTable.upsertEntity(
          { partitionKey: safeKey(userId), rowKey: safeKey(conversationId), title: cleanTitle, updatedAt: now },
          "Merge"
        );
      }
      return { ...member, title: cleanTitle, updatedAt: now };
    },

    async deleteConversation(userId: string, conversationId: string): Promise<boolean> {
      const member = await this.assertMember(userId, conversationId);
      if (!member) return false;
      // Deleting a group from your sidebar is leaving it; the room and its other members are untouched.
      if (member.type === "group") {
        await detachMember(conversationId, userId);
        return true;
      }
      const userConvTable = await provider.openTable(TABLES.userConversations);
      if (userConvTable) await userConvTable.deleteEntity(safeKey(userId), safeKey(conversationId)).catch(ignoreMissing);
      await purgeConversation(conversationId);
      return true;
    },

    async importConversations(
      user: StoreUser,
      conversations: ImportConversationInput[]
    ): Promise<{ imported: number }> {
      let imported = 0;
      const currentNow = getNow();
      for (const conversation of conversations) {
        if (isExpired(conversation.updatedAt, currentNow, ttlMs)) continue;
        const existing = await this.assertMember(user.userId, conversation.id);
        if (existing) continue;
        try {
          const baseTime = Math.max(1, conversation.updatedAt - conversation.messages.length * 1000);
          await this.ensureDirectConversation(user, conversation.id, conversation.title, baseTime);
          for (let index = 0; index < conversation.messages.length; index += 1) {
            const msg = conversation.messages[index];
            await this.appendMessage(user, conversation.id, {
              id: msg.id,
              role: msg.role,
              senderType: msg.role === "assistant" ? "assistant" : "user",
              senderId: msg.role === "assistant" ? "medeula" : user.userId,
              senderName: msg.role === "assistant" ? "Medeula" : user.name,
              text: msg.text,
              includeWeb: msg.includeWeb,
              sections: msg.sections.map((section) => ({
                ...section,
                status: section.status === "loading" ? "stopped" : section.status
              })),
              status: msg.status === "loading" ? "stopped" : msg.status,
              feedback: msg.feedback,
              feedbackReason: msg.feedbackReason,
              createdAt: baseTime + index * 1000
            });
          }
          imported += 1;
        } catch (error) {
          if (error instanceof ForbiddenConversationError) continue;
          throw error;
        }
      }
      return { imported };
    },

    async createGroupRoom(user: StoreUser, title: string, now = getNow()): Promise<ConversationSummary> {
      const conversationId = randomUUID();
      const pk = safeKey(conversationId);
      const uid = safeKey(user.userId);
      const cleanTitle = title.trim().slice(0, 100) || "Study group";
      const convTable = await provider.openTable(TABLES.conversations);
      const userConvTable = await provider.openTable(TABLES.userConversations);
      const membersTable = await provider.openTable(TABLES.roomMembers);

      if (convTable) {
        const meta: ConversationMetaRow = {
          partitionKey: pk,
          rowKey: META_ROW_KEY,
          type: "group",
          title: cleanTitle,
          createdBy: user.userId,
          createdAt: now,
          updatedAt: now,
          memberCount: 1
        };
        await convTable.upsertEntity(clean(meta), "Replace");
      }

      if (membersTable) {
        const memberRow: RoomMemberRow = clean({
          partitionKey: pk,
          rowKey: uid,
          userId: user.userId,
          displayName: user.name?.trim() || "Member",
          picture: user.picture,
          role: "owner",
          joinedAt: now
        });
        await membersTable.upsertEntity(memberRow, "Replace");
      }

      const summary: ConversationSummary = {
        id: conversationId,
        type: "group",
        title: cleanTitle,
        role: "owner",
        createdAt: now,
        updatedAt: now,
        memberCount: 1
      };

      if (userConvTable) {
        const userRow: UserConversationRow = {
          partitionKey: uid,
          rowKey: pk,
          conversationId,
          type: "group",
          title: cleanTitle,
          role: "owner",
          createdAt: now,
          updatedAt: now,
          memberCount: 1
        };
        await userConvTable.upsertEntity(clean(userRow), "Replace");
      }

      return summary;
    },

    async listRoomMembers(userId: string, conversationId: string): Promise<RoomMember[] | undefined> {
      const member = await this.assertMember(userId, conversationId);
      if (!member) return undefined;
      const membersTable = await provider.openTable(TABLES.roomMembers);
      if (!membersTable) return [];
      const pk = safeKey(conversationId);
      const filter = `PartitionKey eq '${escapeOData(pk)}'`;
      const members: RoomMember[] = [];
      for await (const row of membersTable.listEntities<RoomMemberRow>({ queryOptions: { filter } })) {
        members.push({
          userId: row.userId,
          displayName: row.displayName,
          picture: row.picture,
          role: row.role === "owner" ? "owner" : "member",
          joinedAt: Number(row.joinedAt) || 0
        });
      }
      members.sort((a, b) => (a.role === b.role ? a.joinedAt - b.joinedAt : a.role === "owner" ? -1 : 1));
      return members;
    },

    async createRoomInvite(
      userId: string,
      conversationId: string,
      ttlMs = DEFAULT_INVITE_TTL_MS
    ): Promise<{ code: string; expiresAt: number } | undefined> {
      const member = await this.assertMember(userId, conversationId);
      if (!member || member.type !== "group") return undefined;
      const invitesTable = await provider.openTable(TABLES.invites);
      if (!invitesTable) return undefined;
      const code = randomBytes(18).toString("base64url");
      const now = getNow();
      const expiresAt = now + ttlMs;
      const row: RoomInviteRow = {
        partitionKey: hashInviteCode(code),
        rowKey: INVITE_ROW_KEY,
        conversationId,
        createdBy: userId,
        createdAt: now,
        expiresAt
      };
      await invitesTable.upsertEntity(row, "Replace");
      return { code, expiresAt };
    },

    async joinRoomByInvite(
      user: StoreUser,
      code: string,
      now = getNow()
    ): Promise<{ conversation: ConversationSummary; alreadyMember: boolean } | { error: string; status: number }> {
      const invitesTable = await provider.openTable(TABLES.invites);
      const convTable = await provider.openTable(TABLES.conversations);
      const membersTable = await provider.openTable(TABLES.roomMembers);
      const userConvTable = await provider.openTable(TABLES.userConversations);
      const blockTable = await provider.openTable(TABLES.roomBlocks);
      if (!invitesTable || !convTable || !membersTable || !userConvTable || !blockTable) {
        return { error: "Cloud chat storage is not configured.", status: 503 };
      }

      const invite = await findEntity<RoomInviteRow>(invitesTable, hashInviteCode(code.trim()), INVITE_ROW_KEY);
      if (!invite || invite.revoked) return { error: "This invite link is invalid.", status: 404 };
      if (Number(invite.expiresAt) < now) return { error: "This invite link has expired.", status: 410 };

      const pk = safeKey(invite.conversationId);
      const uid = safeKey(user.userId);
      const meta = await findEntity<ConversationMetaRow>(convTable, pk, META_ROW_KEY);
      if (!meta || meta.type !== "group") return { error: "Group room no longer exists.", status: 404 };
      if (isExpired(meta.updatedAt || meta.createdAt, now, ttlMs)) {
        await purgeConversationCompletely(invite.conversationId, meta.createdBy).catch(() => undefined);
        return { error: "Group room no longer exists.", status: 404 };
      }

      // A removed member keeps their invite link, so the block is what stops them coming straight back in.
      if (await findEntity<RoomBlockRow>(blockTable, pk, uid)) {
        return { error: "The owner removed you from this study group. Ask the owner to unblock you.", status: 403 };
      }

      const existing = await findEntity<UserConversationRow>(userConvTable, uid, pk);
      if (existing) {
        return { conversation: toSummary(existing), alreadyMember: true };
      }

      const creatorStillMember = await findEntity<RoomMemberRow>(membersTable, pk, safeKey(invite.createdBy));
      if (!creatorStillMember) return { error: "This invite link is no longer active.", status: 410 };

      // Claim a seat first. The claim is an ETag-conditional bump of the room's member counter, so simultaneous joins
      // cannot all pass the limit check and overshoot it.
      let claimed = false;
      let claimedCount = 0;
      if (convTable.updateEntity) {
        for (let attempt = 0; attempt < 8 && !claimed; attempt += 1) {
          const current = await findEntity<ConversationMetaRow>(convTable, pk, META_ROW_KEY);
          if (!current || current.type !== "group") return { error: "Group room no longer exists.", status: 404 };
          const count = Number(current.memberCount) || 1;
          if (count >= MAX_ROOM_MEMBERS) return { error: `This group has reached the ${MAX_ROOM_MEMBERS}-member limit.`, status: 409 };
          try {
            await convTable.updateEntity({ partitionKey: pk, rowKey: META_ROW_KEY, memberCount: count + 1, updatedAt: now }, "Merge", { etag: current.etag });
            claimed = true;
            claimedCount = count + 1;
          } catch (error) {
            if (statusOf(error) !== 412) throw error;
          }
        }
        if (!claimed) return { error: "This group is busy right now. Please try the invite again.", status: 409 };
      }

      const releaseClaimedSeat = async () => {
        if (!claimed || !convTable.updateEntity) return;
        for (let attempt = 0; attempt < 8; attempt += 1) {
          const current = await findEntity<ConversationMetaRow>(convTable, pk, META_ROW_KEY);
          if (!current) return;
          const next = Math.max(1, (Number(current.memberCount) || 1) - 1);
          try {
            await convTable.updateEntity({ partitionKey: pk, rowKey: META_ROW_KEY, memberCount: next }, "Merge", { etag: current.etag });
            return;
          } catch (error) {
            if (statusOf(error) !== 412) return;
          }
        }
      };

      try {
        const existingMembers: RoomMemberRow[] = [];
        const filter = `PartitionKey eq '${escapeOData(pk)}'`;
        for await (const row of membersTable.listEntities<RoomMemberRow>({ queryOptions: { filter } })) {
          existingMembers.push(row);
        }
        if (existingMembers.some((member) => safeKey(member.userId) === uid || member.rowKey === uid)) {
          await releaseClaimedSeat();
          const currentSummary = await findEntity<UserConversationRow>(userConvTable, uid, pk);
          if (currentSummary) return { conversation: toSummary(currentSummary), alreadyMember: true };
          return {
            conversation: {
              id: invite.conversationId,
              type: "group",
              title: meta.title,
              role: "member",
              createdAt: Number(meta.createdAt) || now,
              updatedAt: now,
              memberCount: existingMembers.length
            },
            alreadyMember: true
          };
        }
        if (!claimed && existingMembers.length >= MAX_ROOM_MEMBERS) {
          return { error: `This group has reached the ${MAX_ROOM_MEMBERS}-member limit.`, status: 409 };
        }

        const memberRow = clean({
          partitionKey: pk,
          rowKey: uid,
          userId: user.userId,
          displayName: user.name?.trim() || "Member",
          picture: user.picture,
          role: "member",
          joinedAt: now
        });
        if (membersTable.createEntity) {
          try {
            await membersTable.createEntity(memberRow);
          } catch (error) {
            if (statusOf(error) === 409) {
              await releaseClaimedSeat();
              const currentSummary = await findEntity<UserConversationRow>(userConvTable, uid, pk);
              if (currentSummary) return { conversation: toSummary(currentSummary), alreadyMember: true };
              return {
                conversation: {
                  id: invite.conversationId,
                  type: "group",
                  title: meta.title,
                  role: "member",
                  createdAt: Number(meta.createdAt) || now,
                  updatedAt: now,
                  memberCount: Math.max(1, existingMembers.length)
                },
                alreadyMember: true
              };
            }
            throw error;
          }
        } else {
          await membersTable.upsertEntity(memberRow, "Replace");
        }

        const nextCount = claimed ? Math.max(claimedCount, existingMembers.length + 1) : existingMembers.length + 1;

        if (!claimed) {
          await convTable.upsertEntity(
            { partitionKey: pk, rowKey: META_ROW_KEY, memberCount: nextCount, updatedAt: now },
            "Merge"
          );
        }

        const newSummary: UserConversationRow = {
          partitionKey: uid,
          rowKey: pk,
          conversationId: invite.conversationId,
          type: "group",
          title: meta.title,
          role: "member",
          createdAt: Number(meta.createdAt) || now,
          updatedAt: now,
          memberCount: nextCount
        };
        await userConvTable.upsertEntity(clean(newSummary), "Replace");

        await Promise.all(existingMembers.map((member) =>
          updateIfExists(userConvTable, { partitionKey: safeKey(member.userId), rowKey: pk, memberCount: nextCount })
        ));

        return { conversation: toSummary(newSummary), alreadyMember: false };
      } catch (error) {
        // The join failed after a seat was claimed: give it back so a failed join does not shrink the room.
        if (claimed) {
          const members: RoomMemberRow[] = [];
          const filter = `PartitionKey eq '${escapeOData(pk)}'`;
          for await (const row of membersTable.listEntities<RoomMemberRow>({ queryOptions: { filter } })) members.push(row);
          await convTable.upsertEntity({ partitionKey: pk, rowKey: META_ROW_KEY, memberCount: Math.max(1, members.length) }, "Merge").catch(() => undefined);
        }
        throw error;
      }
    },

    async removeRoomMember(
      actorUserId: string,
      conversationId: string,
      targetUserId: string
    ): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
      const actor = await this.assertMember(actorUserId, conversationId);
      if (!actor || actor.type !== "group") return { ok: false, error: "Group room not found.", status: 404 };
      if (actorUserId !== targetUserId && actor.role !== "owner") {
        return { ok: false, error: "Only the group owner can remove other members.", status: 403 };
      }
      // Leaving is always allowed and does not block anyone from rejoining.
      if (actorUserId === targetUserId) {
        await detachMember(conversationId, targetUserId);
        return { ok: true };
      }

      const membersTable = await provider.openTable(TABLES.roomMembers);
      const blockTable = await provider.openTable(TABLES.roomBlocks);
      if (!membersTable || !blockTable) return { ok: false, error: "Cloud chat storage is not configured.", status: 503 };
      const target = await findEntity<RoomMemberRow>(membersTable, safeKey(conversationId), safeKey(targetUserId));
      if (!target) return { ok: false, error: "That person is not in this group.", status: 404 };
      if (target.role === "owner") return { ok: false, error: "The group owner cannot be removed.", status: 403 };

      // Block before detaching. If the block write fails, nothing has changed yet and the owner can simply retry.
      const block: RoomBlockRow = {
        partitionKey: safeKey(conversationId),
        rowKey: safeKey(targetUserId),
        userId: targetUserId,
        displayName: target.displayName,
        blockedBy: actorUserId,
        blockedAt: getNow()
      };
      await blockTable.upsertEntity(block, "Replace");
      await detachMember(conversationId, targetUserId);
      return { ok: true };
    },

    async listRoomBlocks(
      actorUserId: string,
      conversationId: string
    ): Promise<{ ok: true; blocks: RoomBlock[] } | { ok: false; error: string; status: number }> {
      const actor = await this.assertMember(actorUserId, conversationId);
      if (!actor || actor.type !== "group") return { ok: false, error: "Group room not found.", status: 404 };
      if (actor.role !== "owner") return { ok: false, error: "Only the group owner can see removed members.", status: 403 };
      const blockTable = await provider.openTable(TABLES.roomBlocks);
      if (!blockTable) return { ok: true, blocks: [] };
      const filter = `PartitionKey eq '${escapeOData(safeKey(conversationId))}'`;
      const blocks: RoomBlock[] = [];
      for await (const row of blockTable.listEntities<RoomBlockRow>({ queryOptions: { filter } })) {
        blocks.push({ userId: row.userId, displayName: row.displayName, blockedAt: Number(row.blockedAt) || 0 });
      }
      blocks.sort((a, b) => b.blockedAt - a.blockedAt);
      return { ok: true, blocks };
    },

    async unblockRoomMember(
      actorUserId: string,
      conversationId: string,
      targetUserId: string
    ): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
      const actor = await this.assertMember(actorUserId, conversationId);
      if (!actor || actor.type !== "group") return { ok: false, error: "Group room not found.", status: 404 };
      if (actor.role !== "owner") return { ok: false, error: "Only the group owner can unblock members.", status: 403 };
      const blockTable = await provider.openTable(TABLES.roomBlocks);
      if (blockTable) await blockTable.deleteEntity(safeKey(conversationId), safeKey(targetUserId)).catch(ignoreMissing);
      return { ok: true };
    },

    async tryAcquireBotLock(conversationId: string, lockMs = BOT_LOCK_MS, now = getNow()): Promise<string | undefined> {
      const convTable = await provider.openTable(TABLES.conversations);
      if (!convTable) return randomUUID();
      const pk = safeKey(conversationId);
      const meta = await findEntity<ConversationMetaRow>(convTable, pk, META_ROW_KEY);
      if (!meta) return undefined;
      if (meta.botBusyUntil && Number(meta.botBusyUntil) > now) return undefined;

      const lockId = randomUUID();
      const update = {
        partitionKey: pk,
        rowKey: META_ROW_KEY,
        botLockId: lockId,
        botBusyUntil: now + lockMs
      };
      try {
        if (convTable.updateEntity && meta.etag) {
          await convTable.updateEntity(update, "Merge", { etag: meta.etag });
        } else {
          await convTable.upsertEntity(update, "Merge");
        }
        return lockId;
      } catch (error) {
        if (statusOf(error) === 412) return undefined;
        throw error;
      }
    },

    async releaseBotLock(conversationId: string, lockId: string): Promise<void> {
      const convTable = await provider.openTable(TABLES.conversations);
      if (!convTable) return;
      const pk = safeKey(conversationId);
      const meta = await findEntity<ConversationMetaRow>(convTable, pk, META_ROW_KEY);
      if (!meta || meta.botLockId !== lockId) return;
      await convTable.upsertEntity(
        { partitionKey: pk, rowKey: META_ROW_KEY, botLockId: "", botBusyUntil: 0 },
        "Merge"
      );
    },

    async purgeExpired(now = getNow()): Promise<{ conversationsPurged: number; messagesPurged: number; invitesPurged: number }> {
      let conversationsPurged = 0;
      let messagesPurged = 0;
      let invitesPurged = 0;

      if (ttlMs > 0) {
        const convTable = await provider.openTable(TABLES.conversations);
        if (convTable) {
          const expiredConvs: ConversationMetaRow[] = [];
          for await (const row of convTable.listEntities<ConversationMetaRow>()) {
            if (row.rowKey === META_ROW_KEY && isExpired(row.updatedAt || row.createdAt, now, ttlMs)) {
              expiredConvs.push(row);
            }
          }
          for (const conv of expiredConvs) {
            await purgeConversationCompletely(conv.partitionKey, conv.createdBy);
            conversationsPurged += 1;
          }
        }

        const userConvTable = await provider.openTable(TABLES.userConversations);
        if (userConvTable) {
          const expiredUserRows: UserConversationRow[] = [];
          for await (const row of userConvTable.listEntities<UserConversationRow>()) {
            if (isExpired(row.updatedAt || row.createdAt, now, ttlMs)) {
              expiredUserRows.push(row);
            }
          }
          for (const row of expiredUserRows) {
            await userConvTable.deleteEntity(row.partitionKey, row.rowKey).catch(ignoreMissing);
          }
        }

        const msgTable = await provider.openTable(TABLES.messages);
        if (msgTable) {
          const blobs = await provider.openBlobContainer();
          const expiredMsgs: MessageRow[] = [];
          for await (const row of msgTable.listEntities<MessageRow>()) {
            if (row.rowKey.startsWith(CASE_GUARD_PREFIX)) continue;
            if (isExpired(row.createdAt, now, ttlMs)) {
              expiredMsgs.push(row);
            }
          }
          for (const row of expiredMsgs) {
            if (row.blobRef && blobs) {
              await blobs.deleteBlob(row.blobRef).catch(() => undefined);
            }
            await msgTable.deleteEntity(row.partitionKey, row.rowKey).catch(ignoreMissing);
            messagesPurged += 1;
          }
        }
      }

      const invitesTable = await provider.openTable(TABLES.invites);
      if (invitesTable) {
        const expiredInvites: RoomInviteRow[] = [];
        for await (const row of invitesTable.listEntities<RoomInviteRow>()) {
          if (Number(row.expiresAt) > 0 && Number(row.expiresAt) < now) {
            expiredInvites.push(row);
          }
        }
        for (const row of expiredInvites) {
          await invitesTable.deleteEntity(row.partitionKey, row.rowKey).catch(ignoreMissing);
          invitesPurged += 1;
        }
      }

      return { conversationsPurged, messagesPurged, invitesPurged };
    }
  };
}

export const defaultChatStore: ChatStore = createAzureStorageChatStore();
