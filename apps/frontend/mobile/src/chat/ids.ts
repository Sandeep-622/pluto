import { randomUUID } from "expo-crypto";

// One analytics session per app launch. The web starts a session per visit, and chat and feedback requests carry it.
let sessionId: string | undefined;

export function appSessionId(): string {
  sessionId ??= randomUUID();
  return sessionId;
}
