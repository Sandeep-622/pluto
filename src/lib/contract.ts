import { config, z } from "zod";

config({ jitless: true }); // Same CSP-friendly zod setting as src/lib/auth.ts.

export const sectionSchema = z.enum(["web", "books", "combined"]);
export type SectionKind = z.infer<typeof sectionSchema>;
export const sourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("books"), id: z.string(), title: z.string() }),
  z.object({ kind: z.literal("web"), id: z.string(), title: z.string(), url: z.string().url() })
]);
export type Source = z.infer<typeof sourceSchema>;

const publicImageUrlSchema = z.string().max(4096).url().refine((value) => {
  const parsed = safeUrl(value);
  if (!parsed) return false;
  const url = new URL(parsed);
  return url.protocol === "https:" && !url.username && !url.password && !url.port
    && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(url.hostname)
    && !/\.(?:localhost|local|internal|lan|home|invalid)$/i.test(url.hostname)
    && !/(?:^|\.)home\.arpa$/i.test(url.hostname);
}, "Images must use a public HTTPS URL without credentials or a custom port.").transform((value) => new URL(value).href);

export const webImageSchema = z.object({
  url: publicImageUrlSchema,
  sourceUrl: publicImageUrlSchema,
  thumbnailUrl: publicImageUrlSchema.optional(),
  caption: z.string().trim().min(1).max(1000).optional()
});
export type WebImage = z.infer<typeof webImageSchema>;

export const sectionStateSchema = z.object({
  kind: sectionSchema,
  text: z.string(),
  sources: z.array(sourceSchema).max(50),
  status: z.enum(["loading", "complete", "error", "stopped"]),
  notice: z.string().optional(),
  images: z.array(webImageSchema).max(3).optional(),
  imageNotice: z.string().max(300).optional()
});
export type AnswerSection = z.infer<typeof sectionStateSchema>;

// Opaque client-generated identifiers used only to join analytics rows.
export const trackingIdSchema = z.string().min(8).max(100).regex(/^[A-Za-z0-9_-]+$/);

export const chatRequestSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  includeWeb: z.boolean().default(false),
  answerFormat: z.literal("combined").optional(),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().max(8000),
    includeWeb: z.boolean().default(false)
  }).strict()).max(6).default([]),
  userMessageId: trackingIdSchema.optional(),
  messageId: trackingIdSchema.optional(),
  sessionId: trackingIdSchema.optional(),
  conversationId: trackingIdSchema.optional()
}).strict();
export type ChatRequest = z.infer<typeof chatRequestSchema>;

export function answerHistoryTurn(sections: AnswerSection[], status: AnswerSection["status"]): ChatRequest["history"][number] | undefined {
  if (status !== "complete" && status !== "error") return undefined;
  const section = sections.find((item) => (item.kind === "books" || item.kind === "combined")
    && item.status === "complete" && !item.notice && item.sources.length > 0);
  if (!section) return undefined;
  return { role: "assistant", content: section.text.slice(0, 4000), includeWeb: section.kind === "combined" };
}

export const feedbackValueSchema = z.enum(["helpful", "not_helpful"]);
export type FeedbackValue = z.infer<typeof feedbackValueSchema>;

export const feedbackReasonSchema = z.enum(["inaccurate", "not_relevant", "incomplete", "bad_sources", "other"]);
export type FeedbackReason = z.infer<typeof feedbackReasonSchema>;
export const feedbackReasonOptions: { value: FeedbackReason; label: string }[] = [
  { value: "inaccurate", label: "Inaccurate" },
  { value: "not_relevant", label: "Not relevant" },
  { value: "incomplete", label: "Incomplete" },
  { value: "bad_sources", label: "Poor sources" },
  { value: "other", label: "Other" }
];

export const feedbackRequestSchema = z.object({
  messageId: z.string().min(1).max(100),
  feedback: feedbackValueSchema,
  includeWeb: z.boolean().default(false),
  reason: feedbackReasonSchema.optional(),
  sessionId: trackingIdSchema.optional(),
  conversationId: trackingIdSchema.optional()
}).strict();
export type FeedbackRequest = z.infer<typeof feedbackRequestSchema>;

export const roleSchema = z.enum(["doctor", "resident", "mbbs_student", "phd_researcher", "nursing_allied", "pharmacy", "other"]);
export type Role = z.infer<typeof roleSchema>;
export const roleOptions: { value: Role; label: string; hint: string }[] = [
  { value: "doctor", label: "Doctor", hint: "Practising physician or specialist" },
  { value: "resident", label: "Resident", hint: "Postgraduate trainee (MD / MS / DNB)" },
  { value: "mbbs_student", label: "MBBS student", hint: "Undergraduate medical student" },
  { value: "phd_researcher", label: "PhD / researcher", hint: "Doctoral or research work" },
  { value: "nursing_allied", label: "Nursing / allied health", hint: "Nurse, physio, technician and others" },
  { value: "pharmacy", label: "Pharmacy", hint: "Pharmacist or pharmacy student" },
  { value: "other", label: "Something else", hint: "Anything not listed here" }
];

export const ageBandSchema = z.enum(["under_18", "18_24", "25_34", "35_44", "45_54", "55_plus", "prefer_not_to_say"]);
export type AgeBand = z.infer<typeof ageBandSchema>;
export const ageBandOptions: { value: AgeBand; label: string }[] = [
  { value: "under_18", label: "Under 18" },
  { value: "18_24", label: "18 – 24" },
  { value: "25_34", label: "25 – 34" },
  { value: "35_44", label: "35 – 44" },
  { value: "45_54", label: "45 – 54" },
  { value: "55_plus", label: "55 and over" },
  { value: "prefer_not_to_say", label: "Prefer not to say" }
];

export const profileRequestSchema = z.object({ role: roleSchema, ageBand: ageBandSchema }).strict();
export type ProfileRequest = z.infer<typeof profileRequestSchema>;
export type ProfileResponse = { completed: boolean; role?: Role; ageBand?: AgeBand };

/* Doctor verification: only the five details needed to check the medical council register are collected. */
export const medicalCouncilOptions = [
  { value: "nmc", label: "National Medical Commission (NMC)" },
  { value: "mci", label: "Medical Council of India (before 2020)" },
  { value: "andhra_pradesh", label: "Andhra Pradesh Medical Council" },
  { value: "arunachal_pradesh", label: "Arunachal Pradesh Medical Council" },
  { value: "assam", label: "Assam Medical Council" },
  { value: "bihar", label: "Bihar Medical Council" },
  { value: "chhattisgarh", label: "Chhattisgarh Medical Council" },
  { value: "delhi", label: "Delhi Medical Council" },
  { value: "goa", label: "Goa Medical Council" },
  { value: "gujarat", label: "Gujarat Medical Council" },
  { value: "haryana", label: "Haryana Medical Council" },
  { value: "himachal_pradesh", label: "Himachal Pradesh Medical Council" },
  { value: "jammu_kashmir", label: "Jammu & Kashmir Medical Council" },
  { value: "jharkhand", label: "Jharkhand Medical Council" },
  { value: "karnataka", label: "Karnataka Medical Council" },
  { value: "kerala", label: "Travancore-Cochin Medical Council (Kerala)" },
  { value: "madhya_pradesh", label: "Madhya Pradesh Medical Council" },
  { value: "maharashtra", label: "Maharashtra Medical Council" },
  { value: "manipur", label: "Manipur Medical Council" },
  { value: "mizoram", label: "Mizoram Medical Council" },
  { value: "nagaland", label: "Nagaland Medical Council" },
  { value: "odisha", label: "Odisha Council of Medical Registration" },
  { value: "punjab", label: "Punjab Medical Council" },
  { value: "rajasthan", label: "Rajasthan Medical Council" },
  { value: "sikkim", label: "Sikkim Medical Council" },
  { value: "tamil_nadu", label: "Tamil Nadu Medical Council" },
  { value: "telangana", label: "Telangana State Medical Council" },
  { value: "tripura", label: "Tripura Medical Council" },
  { value: "uttar_pradesh", label: "Uttar Pradesh Medical Council" },
  { value: "uttarakhand", label: "Uttarakhand Medical Council" },
  { value: "west_bengal", label: "West Bengal Medical Council" }
] as const;
export const medicalCouncilSchema = z.enum(medicalCouncilOptions.map((option) => option.value) as [MedicalCouncil, ...MedicalCouncil[]]);
export type MedicalCouncil = typeof medicalCouncilOptions[number]["value"];
export function medicalCouncilLabel(value: string): string {
  return medicalCouncilOptions.find((option) => option.value === value)?.label ?? value;
}

export const earliestRegistrationYear = 1950;
export const phoneSchema = z.string().trim().regex(/^\d{10}$/, "Enter a 10-digit phone number.");
export const registrationNumberSchema = z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9][A-Za-z0-9 ./-]*$/, "Use letters, numbers, spaces, dots, slashes or dashes.");
export const registrationYearSchema = z.number().int().min(earliestRegistrationYear).refine((year) => year <= new Date().getFullYear(), "The year cannot be in the future.");

export const doctorVerificationRequestSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
  registrationNumber: registrationNumberSchema,
  council: medicalCouncilSchema,
  registrationYear: registrationYearSchema,
  // The applicant confirms the details are theirs; nothing is stored without it.
  consent: z.literal(true)
}).strict();
export type DoctorVerificationRequest = z.infer<typeof doctorVerificationRequestSchema>;
export type DoctorVerificationDetails = Omit<DoctorVerificationRequest, "consent">;

export const verificationStatusSchema = z.enum(["none", "pending", "approved", "declined"]);
export type VerificationStatus = z.infer<typeof verificationStatusSchema>;
export type DoctorVerificationResponse = {
  status: VerificationStatus;
  details?: DoctorVerificationDetails;
  submittedAt?: string;
  reviewedAt?: string;
  reviewNote?: string;
  /** True when this account may approve or decline other doctors' requests. */
  isReviewer?: boolean;
};

export const reviewerUserIdSchema = z.string().regex(/^[a-f0-9]{32}$/);
export const verificationDecisionSchema = z.object({
  userId: reviewerUserIdSchema,
  decision: z.enum(["approve", "decline"]),
  note: z.string().trim().max(500).optional()
}).strict();
export type VerificationDecision = z.infer<typeof verificationDecisionSchema>;
export type VerificationReviewItem = DoctorVerificationDetails & {
  userId: string;
  email: string;
  status: Exclude<VerificationStatus, "none">;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
};

export const deviceSchema = z.enum(["mobile", "tablet", "desktop"]);
export const uiEventNameSchema = z.enum([
  "suggestion_clicked", "web_toggled", "new_chat", "conversation_opened", "conversation_deleted",
  "history_cleared", "citation_clicked", "query_stopped", "feedback_reason_shown", "sign_out"
]);
export type UiEventName = z.infer<typeof uiEventNameSchema>;

export const trackRequestSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("session_start"),
    sessionId: trackingIdSchema,
    device: deviceSchema,
    locale: z.string().max(20).optional(),
    timeZone: z.string().max(64).optional()
  }).strict(),
  z.object({ type: z.literal("session_heartbeat"), sessionId: trackingIdSchema, activeSeconds: z.number().int().min(0).max(86400) }).strict(),
  z.object({ type: z.literal("session_end"), sessionId: trackingIdSchema, activeSeconds: z.number().int().min(0).max(86400) }).strict(),
  z.object({
    type: z.literal("ui"),
    sessionId: trackingIdSchema,
    name: uiEventNameSchema,
    detail: z.string().max(60).optional(),
    includeWeb: z.boolean().optional()
  }).strict()
]);
export type TrackRequest = z.infer<typeof trackRequestSchema>;

export const streamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start"), section: sectionSchema }),
  z.object({ type: z.literal("delta"), section: sectionSchema, text: z.string() }),
  z.object({
    type: z.literal("sources"), section: sectionSchema, sources: z.array(sourceSchema),
    images: z.array(webImageSchema).max(3).optional(), imageNotice: z.string().max(300).optional()
  }).refine((event) => event.section !== "books" || (event.images === undefined && event.imageNotice === undefined), "Images require web findings."),
  z.object({ type: z.literal("notice"), section: sectionSchema, message: z.string() }),
  z.object({ type: z.literal("section-done"), section: sectionSchema }),
  z.object({ type: z.literal("error"), section: sectionSchema, message: z.string() }),
  z.object({ type: z.literal("done") })
]);
export type ChatEvent = z.infer<typeof streamEventSchema>;

export function safeUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export const conversationTypeSchema = z.enum(["direct", "group"]);
export type ConversationType = z.infer<typeof conversationTypeSchema>;

export const conversationRoleSchema = z.enum(["owner", "member"]);
export type ConversationRole = z.infer<typeof conversationRoleSchema>;

export const senderTypeSchema = z.enum(["user", "assistant", "system"]);
export type SenderType = z.infer<typeof senderTypeSchema>;

/** A member's user ID, as stored on a message's mentions. The server checks each one against the group's current members. */
export const mentionIdSchema = z.string().min(1).max(100);
export const maxMentionsPerMessage = 25;

export const cloudMessageSchema = z.object({
  id: z.string().min(1).max(100),
  seq: z.string().min(1).max(120),
  role: z.enum(["user", "assistant"]),
  senderType: senderTypeSchema,
  senderId: z.string().min(1).max(100),
  senderName: z.string().max(120).optional(),
  text: z.string().max(100000),
  includeWeb: z.boolean(),
  sections: z.array(sectionStateSchema).max(2),
  status: z.enum(["loading", "complete", "error", "stopped"]),
  feedback: feedbackValueSchema.optional(),
  feedbackReason: feedbackReasonSchema.optional(),
  mentions: z.array(mentionIdSchema).max(maxMentionsPerMessage).optional(),
  createdAt: z.number()
});
export type CloudMessage = z.infer<typeof cloudMessageSchema>;

export const conversationSummarySchema = z.object({
  id: trackingIdSchema,
  type: conversationTypeSchema,
  title: z.string().trim().min(1).max(100),
  role: conversationRoleSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
  lastPreview: z.string().max(200).optional(),
  memberCount: z.number().int().min(1).default(1)
});
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;

export const updateConversationRequestSchema = z.object({
  title: z.string().trim().min(1).max(100)
}).strict();
export type UpdateConversationRequest = z.infer<typeof updateConversationRequestSchema>;

export const importConversationSchema = z.object({
  id: trackingIdSchema,
  title: z.string().trim().min(1).max(100),
  updatedAt: z.number(),
  messages: z.array(z.object({
    id: z.string().min(1).max(100),
    role: z.enum(["user", "assistant"]),
    text: z.string().max(100000),
    includeWeb: z.boolean(),
    sections: z.array(sectionStateSchema).max(2),
    status: z.enum(["loading", "complete", "error", "stopped"]),
    feedback: feedbackValueSchema.optional(),
    feedbackReason: feedbackReasonSchema.optional()
  })).max(100)
});
export type ImportConversationInput = z.infer<typeof importConversationSchema>;

export const importConversationsRequestSchema = z.object({
  conversations: z.array(importConversationSchema).min(1).max(30)
}).strict();
export type ImportConversationsRequest = z.infer<typeof importConversationsRequestSchema>;

export const roomMemberSchema = z.object({
  userId: z.string().min(1).max(100),
  displayName: z.string().min(1).max(120),
  picture: z.string().url().max(2048).optional(),
  role: conversationRoleSchema,
  joinedAt: z.number()
});
export type RoomMember = z.infer<typeof roomMemberSchema>;

/** A person the owner removed from a group. They cannot rejoin until the owner unblocks them. */
export const roomBlockSchema = z.object({
  userId: z.string().min(1).max(100),
  displayName: z.string().min(1).max(120),
  blockedAt: z.number()
});
export type RoomBlock = z.infer<typeof roomBlockSchema>;

export const createRoomRequestSchema = z.object({
  title: z.string().trim().min(1).max(100)
}).strict();
export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;

export const joinRoomRequestSchema = z.object({
  code: z.string().trim().min(8).max(120)
}).strict();
export type JoinRoomRequest = z.infer<typeof joinRoomRequestSchema>;

export const roomMessageRequestSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  includeWeb: z.boolean().default(true),
  clientMessageId: trackingIdSchema.optional(),
  mentions: z.array(mentionIdSchema).max(maxMentionsPerMessage).optional()
}).strict();
export type RoomMessageRequest = z.infer<typeof roomMessageRequestSchema>;

export const roomAskRequestSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  includeWeb: z.boolean().default(true),
  answerFormat: z.literal("combined").optional(),
  messageId: trackingIdSchema.optional(),
  sessionId: trackingIdSchema.optional()
}).strict();
export type RoomAskRequest = z.infer<typeof roomAskRequestSchema>;

export const realtimeNegotiateRequestSchema = z.object({
  conversationId: trackingIdSchema
}).strict();
export type RealtimeNegotiateRequest = z.infer<typeof realtimeNegotiateRequestSchema>;

export const roomRealtimeEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("message.created"),
    roomId: trackingIdSchema,
    message: cloudMessageSchema
  }),
  z.object({
    type: z.literal("bot.delta"),
    roomId: trackingIdSchema,
    messageId: z.string().min(1).max(100),
    sections: z.array(sectionStateSchema).max(2)
  }),
  z.object({
    type: z.literal("bot.done"),
    roomId: trackingIdSchema,
    messageId: z.string().min(1).max(100),
    status: z.enum(["complete", "error", "stopped"]),
    sections: z.array(sectionStateSchema).max(2)
  }),
  z.object({
    type: z.literal("members.changed"),
    roomId: trackingIdSchema
  })
]);
export type RoomRealtimeEvent = z.infer<typeof roomRealtimeEventSchema>;

export function hasMedeulaMention(text: string): boolean {
  return /(?:^|\s)(?:@medeula|\/ask)(?:\b|$)/i.test(text);
}

export function stripMedeulaMention(text: string): string {
  return text.replace(/(?:^|\s)(?:@medeula|\/ask)(?:\b|:|,)?/gi, " ").replace(/\s+/g, " ").trim();
}

export function applyChatEventToSections(sections: AnswerSection[], event: ChatEvent): AnswerSection[] {
  if (event.type === "done") return sections;
  const next = [...sections];
  let index = next.findIndex((section) => section.kind === event.section);
  if (index === -1) {
    next.push({ kind: event.section, text: "", sources: [], status: "loading" });
    index = next.length - 1;
  }
  const section: AnswerSection = { ...next[index] };
  if (event.type === "delta") section.text += event.text;
  if (event.type === "sources") {
    section.sources = event.sources;
    if (event.images) { section.images = event.images; section.imageNotice = event.imageNotice; }
  }
  if (event.type === "notice" || event.type === "error") {
    section.notice = [section.notice, event.message].filter(Boolean).join("\n");
    if (event.type === "error") section.status = "error";
  }
  if (event.type === "section-done") section.status = "complete";
  next[index] = section;
  next.sort((a, b) => a.kind === b.kind ? 0 : a.kind === "web" ? -1 : 1);
  return next;
}
