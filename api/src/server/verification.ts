import { odata, type TableClient } from "@azure/data-tables";
import type {
  DoctorVerificationDetails,
  DoctorVerificationResponse,
  MedicalCouncil,
  VerificationDecision,
  VerificationReviewItem,
  VerificationStatus
} from "../../../src/lib/contract";
import { clean, findEntity, openTable, statusOf, userIdFor, type AnalyticsUser } from "./analytics";

/*
 * plutodoctorverifications  one row per applicant  (PK "verification", RK userId)
 * Holds only the details needed to check the medical council register, plus the review outcome.
 * Unlike the analytics tables this one carries the email and phone, so access to it must stay with reviewers.
 */
const tableName = "plutodoctorverifications";
const partition = "verification";
const listLimit = 200;

type VerificationRow = DoctorVerificationDetails & {
  partitionKey: string;
  rowKey: string;
  userId: string;
  userEmail: string;
  status: Exclude<VerificationStatus, "none">;
  submittedAt: string;
  consentAt: string;
  submissionCount: number;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
  etag?: string;
};

export type SubmitResult = "ok" | "conflict" | "unavailable" | "error";
export type DecideResult = "ok" | "not_found" | "conflict" | "unavailable" | "error";

export type VerificationStore = {
  /** Resolves to undefined only when the lookup failed. With no storage configured nobody has applied. */
  get(user: AnalyticsUser): Promise<DoctorVerificationResponse | undefined>;
  submit(user: AnalyticsUser, details: DoctorVerificationDetails): Promise<SubmitResult>;
  /** Resolves to undefined when the list could not be read. */
  list(status: Exclude<VerificationStatus, "none">): Promise<VerificationReviewItem[] | undefined>;
  decide(decision: VerificationDecision, reviewerEmail: string): Promise<DecideResult>;
};

/** Reviewers are the Google accounts listed in VERIFICATION_ADMIN_EMAILS (comma separated). Empty means nobody. */
export function isVerificationReviewer(email: string): boolean {
  const allowed = (process.env.VERIFICATION_ADMIN_EMAILS ?? "").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}

function details(row: VerificationRow): DoctorVerificationDetails {
  return {
    fullName: row.fullName,
    phone: row.phone,
    registrationNumber: row.registrationNumber,
    council: row.council as MedicalCouncil,
    registrationYear: Number(row.registrationYear)
  };
}

function warn(label: string, error: unknown): void {
  console.warn(`${label} failed`, { type: error instanceof Error ? error.name : "unknown", status: statusOf(error) });
}

async function table(): Promise<TableClient | undefined> {
  return openTable(tableName);
}

export function createVerificationStore(open: () => Promise<TableClient | undefined> = table): VerificationStore {
  return {
    async get(user) {
      try {
        const client = await open();
        if (!client) return { status: "none" };
        const row = await findEntity<VerificationRow>(client, partition, userIdFor(user.sub));
        if (!row) return { status: "none" };
        return clean({
          status: row.status,
          details: details(row),
          submittedAt: row.submittedAt,
          reviewedAt: row.reviewedAt,
          reviewNote: row.status === "declined" ? row.reviewNote : undefined
        });
      } catch (error) {
        warn("Verification read", error);
        return undefined;
      }
    },

    async submit(user, input) {
      try {
        const client = await open();
        if (!client) return "unavailable";
        const userId = userIdFor(user.sub);
        const existing = await findEntity<VerificationRow>(client, partition, userId);
        // Pending and approved requests are final from the applicant's side. Only a declined one can be sent again.
        if (existing && existing.status !== "declined") return "conflict";
        const now = new Date().toISOString();
        const row: VerificationRow = {
          partitionKey: partition,
          rowKey: userId,
          userId,
          userEmail: user.email,
          ...input,
          status: "pending",
          submittedAt: now,
          consentAt: now,
          submissionCount: (existing?.submissionCount ?? 0) + 1
        };
        if (!existing) await client.createEntity(row);
        // Replace drops the previous review fields. The etag stops a reviewer's decision being overwritten mid-flight.
        else await client.updateEntity(row, "Replace", { etag: existing.etag });
        return "ok";
      } catch (error) {
        const status = statusOf(error);
        if (status === 409 || status === 412) return "conflict";
        warn("Verification write", error);
        return "error";
      }
    },

    async list(status) {
      try {
        const client = await open();
        if (!client) return [];
        const items: VerificationReviewItem[] = [];
        const rows = client.listEntities<VerificationRow>({ queryOptions: { filter: odata`PartitionKey eq ${partition} and status eq ${status}` } });
        for await (const row of rows) {
          items.push(clean({
            ...details(row),
            userId: row.userId,
            email: row.userEmail,
            status: row.status,
            submittedAt: row.submittedAt,
            reviewedAt: row.reviewedAt,
            reviewedBy: row.reviewedBy,
            reviewNote: row.reviewNote
          }));
          if (items.length >= listLimit) break;
        }
        // Oldest pending first so nobody waits at the back of the queue; reviewed lists show the latest first.
        items.sort((a, b) => status === "pending" ? a.submittedAt.localeCompare(b.submittedAt) : (b.reviewedAt ?? "").localeCompare(a.reviewedAt ?? ""));
        return items;
      } catch (error) {
        warn("Verification list", error);
        return undefined;
      }
    },

    async decide(decision, reviewerEmail) {
      try {
        const client = await open();
        if (!client) return "unavailable";
        const existing = await findEntity<VerificationRow>(client, partition, decision.userId);
        if (!existing) return "not_found";
        await client.updateEntity({
          partitionKey: partition,
          rowKey: decision.userId,
          status: decision.decision === "approve" ? "approved" : "declined",
          reviewedAt: new Date().toISOString(),
          reviewedBy: reviewerEmail,
          // Merge keeps an old note unless a new one is written, so always write the field.
          reviewNote: decision.note ?? ""
        }, "Merge", { etag: existing.etag });
        return "ok";
      } catch (error) {
        if (statusOf(error) === 412) return "conflict";
        warn("Verification review", error);
        return "error";
      }
    }
  };
}

export const defaultVerificationStore = createVerificationStore();
