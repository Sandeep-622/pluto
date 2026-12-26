import { createHmac } from "node:crypto";
import type { RoomRealtimeEvent } from "../../../../packages/shared/src/contract";

export type WebPubSubConfig = {
  endpoint: string;
  accessKey: string;
  hub: string;
};

export type NegotiateResult =
  | { enabled: true; url: string; group: string; expiresAt: number }
  | { enabled: false };

export interface RealtimeService {
  isEnabled(): boolean;
  negotiateRoomClient(userId: string, roomId: string, nowMs?: number): NegotiateResult;
  publishRoomEvent(roomId: string, event: RoomRealtimeEvent): Promise<boolean>;
  /** Stops a user's open sockets from receiving the room's events after they leave or are removed. */
  removeUserFromRoom(roomId: string, userId: string): Promise<boolean>;
}

export function roomGroupName(roomId: string): string {
  return `room:${roomId}`;
}

export function parseWebPubSubConnectionString(
  raw: string | undefined,
  hub = "medeula"
): WebPubSubConfig | undefined {
  if (!raw?.trim()) return undefined;
  let endpoint = "";
  let accessKey = "";
  for (const segment of raw.split(";")) {
    const idx = segment.indexOf("=");
    if (idx <= 0) continue;
    const key = segment.slice(0, idx).trim().toLowerCase();
    const value = segment.slice(idx + 1).trim();
    if (key === "endpoint") endpoint = value.replace(/\/+$/, "");
    else if (key === "accesskey") accessKey = value;
  }
  if (!endpoint || !accessKey) return undefined;
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
  } catch {
    return undefined;
  }
  const cleanHub = hub.trim() || "medeula";
  return { endpoint, accessKey, hub: cleanHub };
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export function signWebPubSubJwt(
  accessKey: string,
  payload: Record<string, unknown>
): string {
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64Url(JSON.stringify(payload));
  const signature = base64Url(
    createHmac("sha256", accessKey).update(`${header}.${body}`).digest()
  );
  return `${header}.${body}.${signature}`;
}

export function createRealtimeService(
  connectionStringProvider: () => string | undefined = () => process.env.WEBPUBSUB_CONNECTION_STRING,
  hubProvider: () => string = () => process.env.WEBPUBSUB_HUB ?? "medeula",
  fetchImpl: typeof fetch = fetch
): RealtimeService {
  const getConfig = () => parseWebPubSubConnectionString(connectionStringProvider(), hubProvider());

  return {
    isEnabled() {
      return Boolean(getConfig());
    },

    negotiateRoomClient(userId: string, roomId: string, nowMs = Date.now()): NegotiateResult {
      const config = getConfig();
      if (!config) return { enabled: false };
      const group = roomGroupName(roomId);
      const iat = Math.floor(nowMs / 1000);
      const exp = iat + 3600;
      const wsBase = config.endpoint.replace(/^http/i, "ws");
      const aud = `${wsBase}/client/hubs/${encodeURIComponent(config.hub)}`;
      const token = signWebPubSubJwt(config.accessKey, {
        aud,
        sub: userId,
        role: [`webpubsub.joinLeaveGroup.${group}`],
        iat,
        exp
      });
      return {
        enabled: true,
        url: `${aud}?access_token=${encodeURIComponent(token)}`,
        group,
        expiresAt: exp * 1000
      };
    },

    async publishRoomEvent(roomId: string, event: RoomRealtimeEvent): Promise<boolean> {
      const config = getConfig();
      if (!config) return false;
      const group = roomGroupName(roomId);
      const basePath = `${config.endpoint}/api/hubs/${encodeURIComponent(config.hub)}/groups/${encodeURIComponent(group)}/:send`;
      const iat = Math.floor(Date.now() / 1000);
      const token = signWebPubSubJwt(config.accessKey, {
        aud: basePath,
        iat,
        exp: iat + 60
      });
      try {
        const response = await fetchImpl(`${basePath}?api-version=2021-10-01`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(event),
          signal: AbortSignal.timeout(4000)
        });
        return response.ok;
      } catch (error) {
        console.warn("Web PubSub publish skipped", { type: error instanceof Error ? error.name : "unknown" });
        return false;
      }
    },

    async removeUserFromRoom(roomId: string, userId: string): Promise<boolean> {
      const config = getConfig();
      if (!config) return false;
      const group = roomGroupName(roomId);
      const basePath = `${config.endpoint}/api/hubs/${encodeURIComponent(config.hub)}/users/${encodeURIComponent(userId)}/groups/${encodeURIComponent(group)}`;
      const iat = Math.floor(Date.now() / 1000);
      const token = signWebPubSubJwt(config.accessKey, {
        aud: basePath,
        iat,
        exp: iat + 60
      });
      try {
        const response = await fetchImpl(`${basePath}?api-version=2021-10-01`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(4000)
        });
        return response.ok;
      } catch (error) {
        console.warn("Web PubSub group removal skipped", { type: error instanceof Error ? error.name : "unknown" });
        return false;
      }
    }
  };
}

export const defaultRealtimeService = createRealtimeService();
