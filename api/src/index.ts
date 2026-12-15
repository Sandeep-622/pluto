import { app } from "@azure/functions";
import { createHandlers } from "./http";
import { defaultChatStore } from "./server/chat-store";

app.setup({ enableHttpStream: true });
const handlers = createHandlers();
app.http("chat", { route: "chat", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.chat });
app.http("health", { route: "health", methods: ["GET", "OPTIONS"], authLevel: "anonymous", handler: handlers.health });
app.http("feedback", { route: "feedback", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.feedback });
app.http("profile", { route: "profile", methods: ["GET", "POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.profile });
app.http("verification", { route: "verification", methods: ["GET", "POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.verification });
app.http("verificationReview", { route: "verification/review", methods: ["GET", "POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.verificationReview });
app.http("track", { route: "track", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.track });
app.http("conversations", { route: "conversations/{id?}", methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: handlers.conversations });
app.http("conversationMessages", { route: "conversations/{id}/messages", methods: ["GET", "OPTIONS"], authLevel: "anonymous", handler: handlers.conversationMessages });
app.http("rooms", { route: "rooms/{action?}", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.rooms });
app.http("roomMembers", { route: "rooms/{id}/members/{memberId?}", methods: ["GET", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomMembers });
app.http("roomBlocks", { route: "rooms/{id}/blocks/{blockedId?}", methods: ["GET", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomBlocks });
app.http("roomInvites", { route: "rooms/{id}/invites", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomInvites });
app.http("roomMessages", { route: "rooms/{id}/messages", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomMessages });
app.http("roomAsk", { route: "rooms/{id}/ask", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomAsk });
app.http("realtimeNegotiate", { route: "realtime/negotiate", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.realtimeNegotiate });
app.timer("purgeExpiredChats", {
  schedule: "0 0 3 * * *",
  handler: async (_timer, context) => {
    if (!defaultChatStore.isAvailable()) return;
    const result = await defaultChatStore.purgeExpired();
    context.log("Purged expired chat storage", result);
  }
});
