import { app } from "@azure/functions";
import { createHandlers } from "./http";
import { defaultChatStore } from "./server/chat-store";
import { createCaseHandler, defaultCaseService } from "./cases-http";
import { caseStorageNames } from "./server/case-config";
import { z } from "zod";
import { caseIdSchema } from "../../../packages/shared/src/cases-contract";

app.setup({ enableHttpStream: true });
const handlers = createHandlers();
app.http("cases", { route: "cases/{id?}/{action?}/{fileId?}", methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: createCaseHandler() });
if (process.env.CASE_STORAGE_CONNECTION_STRING) {
  app.storageQueue("caseJobs", {
    queueName: caseStorageNames.queue, connection: "CASE_STORAGE_CONNECTION_STRING",
    handler: async (message: unknown) => {
      const job = z.object({ caseId: caseIdSchema, jobId: caseIdSchema }).strict().parse(message);
      await defaultCaseService().work(job.caseId, job.jobId);
    }
  });
  app.timer("maintainCases", { schedule: "0 * * * * *", handler: async () => { await defaultCaseService().maintenance(); } });
}
app.http("chat", { route: "chat", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.chat });
app.http("health", { route: "health", methods: ["GET", "OPTIONS"], authLevel: "anonymous", handler: handlers.health });
app.http("bookAssets", { route: "book-assets/{releaseId}/{id}/{variant}", methods: ["GET", "OPTIONS"], authLevel: "anonymous", handler: handlers.bookAssets });
app.http("feedback", { route: "feedback", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.feedback });
app.http("profile", { route: "profile", methods: ["GET", "POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.profile });
app.http("track", { route: "track", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.track });
app.http("conversations", { route: "conversations/{id?}", methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: handlers.conversations });
app.http("conversationMessages", { route: "conversations/{id}/messages", methods: ["GET", "OPTIONS"], authLevel: "anonymous", handler: handlers.conversationMessages });
app.http("rooms", { route: "rooms/{action?}", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.rooms });
app.http("roomMembers", { route: "rooms/{id}/members/{memberId?}", methods: ["GET", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomMembers });
app.http("roomBlocks", { route: "rooms/{id}/blocks/{blockedId?}", methods: ["GET", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomBlocks });
app.http("roomInvites", { route: "rooms/{id}/invites", methods: ["POST", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomInvites });
app.http("roomMessages", { route: "rooms/{id}/messages/{messageId?}", methods: ["POST", "PATCH", "DELETE", "OPTIONS"], authLevel: "anonymous", handler: handlers.roomMessages });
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
