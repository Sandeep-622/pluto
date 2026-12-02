const identityDims = ["role", "ageBand"];
const deviceDims = ["device", "locale", "timeZone"];

export const ANALYTICS_TABLES = {
  plutousers: ["userId", "userEmail", ...identityDims, "profileCompletedAt", "profileUpdatedAt", "firstSeenAt", "firstSeenDate", "lastSessionAt", "lastSessionDate", "firstQueryAt", ...deviceDims],
  plutosessions: ["userId", "sessionId", "startedAt", "startDate", "lastHeartbeatAt", "activeSeconds", "endedAt", "endReason", "isNewUser", "isReturningUser", "daysSinceLastVisit", "daysSinceFirstSeen", ...identityDims, ...deviceDims],
  plutoactivity: ["userId", "activityDate", "lastActiveAt", "daysSinceFirstSeen", ...identityDims, "hadSession", "hadQuery"],
  plutoanalytics: ["queryDate=partitionKey", "queryKey=rowKey", "userId", "createdAt", "messageId", "sessionId", "conversationId", ...identityDims, "isFirstQuery", "daysSinceFirstSeen", "includeWeb", "questionLength", "historyCount", "status", "durationMs", "timeToFirstTokenMs", "bookHits", "webHits", "noEvidence", "answerChars", "errorSections", "inputTokens", "outputTokens", "deployment"],
  plutofeedback: ["userId", "messageId", "sessionId", "conversationId", "feedback", "reason", "previousFeedback", "changeCount", "includeWeb", ...identityDims, "date", "createdAt", "updatedAt"],
  plutoevents: ["eventDate=partitionKey", "eventKey=rowKey", "userId", "sessionId", "eventName", "detail", "includeWeb", "createdAt"]
};
