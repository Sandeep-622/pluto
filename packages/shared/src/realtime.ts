import { apiFetch, apiUrl } from "./api";
import { roomRealtimeEventSchema, type RoomRealtimeEvent } from "./contract";

export type NegotiateResponse =
  | { enabled: true; url: string; group: string; expiresAt: number }
  // `failed` means there was no usable answer, so asking again can help. Without it the server has no live updates.
  | { enabled: false; failed?: true };

export async function negotiateRoomRealtime(
  token: string,
  conversationId: string,
  signal?: AbortSignal
): Promise<NegotiateResponse> {
  try {
    const response = await apiFetch(apiUrl("realtime", "negotiate"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ conversationId }),
      signal
    });
    if (!response.ok) return { enabled: false, failed: true };
    const data: unknown = await response.json();
    if (
      typeof data === "object" &&
      data &&
      "enabled" in data &&
      data.enabled === true &&
      "url" in data &&
      typeof data.url === "string" &&
      "group" in data &&
      typeof data.group === "string" &&
      "expiresAt" in data &&
      typeof data.expiresAt === "number"
    ) {
      return { enabled: true, url: data.url, group: data.group, expiresAt: data.expiresAt };
    }
    if (typeof data === "object" && data && "enabled" in data && data.enabled === false) return { enabled: false };
    return { enabled: false, failed: true };
  } catch {
    return { enabled: false, failed: true };
  }
}

export function connectRoomRealtime(options: {
  url: string;
  group: string;
  onEvent: (event: RoomRealtimeEvent) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
}): () => void {
  let closed = false;
  let ackId = 1;
  const socket = new WebSocket(options.url, "json.webpubsub.azure.v1");

  socket.addEventListener("open", () => {
    if (closed) return;
    try {
      socket.send(JSON.stringify({ type: "joinGroup", group: options.group, ackId: ackId++ }));
    } catch { /* Handled by close event. */ }
    options.onConnected?.();
  });

  socket.addEventListener("message", (rawEvent) => {
    if (closed || typeof rawEvent.data !== "string") return;
    try {
      const envelope: unknown = JSON.parse(rawEvent.data);
      if (typeof envelope !== "object" || !envelope || !("type" in envelope)) return;
      if (envelope.type !== "message" || !("data" in envelope)) return;
      const parsed = roomRealtimeEventSchema.safeParse(envelope.data);
      if (parsed.success) options.onEvent(parsed.data);
    } catch { /* Ignore malformed frames. */ }
  });

  socket.addEventListener("close", () => {
    if (!closed) options.onDisconnected?.();
  });

  socket.addEventListener("error", () => {
    try { socket.close(); } catch { /* ignore */ }
  });

  return () => {
    closed = true;
    try { socket.close(); } catch { /* ignore */ }
  };
}
