import { BlobServiceClient } from "@azure/storage-blob";
import { randomUUID } from "node:crypto";
import type { VerificationDetails, VerificationDocumentKind, VerificationResponse, VerificationStatus } from "../../../src/lib/contract";
import { clean, eventRow, findEntity, openTable, storageConnectionString, userIdFor, type AnalyticsUser } from "./analytics";

/*
 * Doctor verification:
 *   plutoverifications        Table, one row per user (PK "verification", RK userId): submitted details + review status.
 *   pluto-verification-docs   Private blob container: {userId}/{submissionId}/{certificate|idProof}.{ext}
 * Documents are too large for Table Storage (1 MB per entity), so the row stores only their blob paths.
 * A reviewer sets `status` to "verified" or "rejected" (and optionally `reviewNote`) on the row after checking the council register.
 */

export const verificationTable = "plutoverifications";
export const verificationContainer = "pluto-verification-docs";
const partition = "verification";

export type VerificationDocument = { kind: VerificationDocumentKind; name: string; type: string; bytes: Uint8Array };

export type VerificationRow = {
  partitionKey: string;
  rowKey: string;
  userId: string;
  userEmail: string;
  status: VerificationStatus;
  reviewNote?: string;
  fullName: string;
  phone: string;
  specialty: string;
  hospital: string;
  registrationNumber: string;
  council: string;
  registrationYear: number;
  consentAt: string;
  submissionId: string;
  submissionCount: number;
  firstSubmittedAt: string;
  submittedAt: string;
  certificateBlob: string;
  certificateName: string;
  certificateType: string;
  certificateSize: number;
  idProofBlob: string;
  idProofName: string;
  idProofType: string;
  idProofSize: number;
};

const extensions: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Returns the file's real type from its first bytes, so a renamed file cannot pass as a PDF or image. */
export function sniffDocumentType(bytes: Uint8Array): string | undefined {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  return undefined;
}

function displayName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f-\u009f\\/]/g, "_").slice(-120) || "document";
}

function toResponse(row: VerificationRow | undefined): VerificationResponse {
  if (!row) return { status: "not_verified" };
  return clean({
    status: row.status,
    submittedAt: row.submittedAt,
    reviewNote: row.reviewNote,
    details: {
      fullName: row.fullName, phone: row.phone, specialty: row.specialty, hospital: row.hospital,
      registrationNumber: row.registrationNumber, council: row.council, registrationYear: row.registrationYear
    } as VerificationResponse["details"]
  });
}

/** Returns undefined when the lookup failed. With no storage configured, nobody can be verified. */
export async function getVerification(user: AnalyticsUser): Promise<VerificationResponse | undefined> {
  try {
    const client = await openTable(verificationTable);
    if (!client) return { status: "not_verified" };
    return toResponse(await findEntity<VerificationRow>(client, partition, userIdFor(user.sub)));
  } catch (error) {
    console.warn("Verification read failed", { type: error instanceof Error ? error.name : "unknown" });
    return undefined;
  }
}

export type SaveVerificationResult =
  | { ok: true; verification: VerificationResponse }
  | { ok: false; reason: "unavailable" | "already_verified" | "failed" };

export async function saveVerification(user: AnalyticsUser, details: VerificationDetails, documents: VerificationDocument[]): Promise<SaveVerificationResult> {
  const connectionString = storageConnectionString();
  if (!connectionString) return { ok: false, reason: "unavailable" };
  try {
    const client = await openTable(verificationTable);
    if (!client) return { ok: false, reason: "unavailable" };
    const userId = userIdFor(user.sub);
    const existing = await findEntity<VerificationRow & { etag: string }>(client, partition, userId);
    if (existing?.status === "verified") return { ok: false, reason: "already_verified" };

    const now = new Date().toISOString();
    const submissionId = `${now.replace(/[-:.TZ]/g, "")}-${randomUUID().slice(0, 8)}`;
    const container = BlobServiceClient.fromConnectionString(connectionString).getContainerClient(verificationContainer);
    await container.createIfNotExists();
    const stored: Record<string, { blob: string; name: string; type: string; size: number }> = {};
    for (const document of documents) {
      const blob = `${userId}/${submissionId}/${document.kind}.${extensions[document.type]}`;
      await container.getBlockBlobClient(blob).uploadData(document.bytes, {
        blobHTTPHeaders: { blobContentType: document.type, blobContentDisposition: "attachment" },
        metadata: { userid: userId, kind: document.kind, submissionid: submissionId }
      });
      stored[document.kind] = { blob, name: displayName(document.name), type: document.type, size: document.bytes.byteLength };
    }

    const row: VerificationRow = {
      partitionKey: partition, rowKey: userId, userId, userEmail: user.email,
      status: "pending",
      fullName: details.fullName, phone: details.phone, specialty: details.specialty, hospital: details.hospital,
      registrationNumber: details.registrationNumber, council: details.council, registrationYear: details.registrationYear,
      consentAt: now,
      submissionId,
      submissionCount: (existing?.submissionCount ?? 0) + 1,
      firstSubmittedAt: existing?.firstSubmittedAt ?? now,
      submittedAt: now,
      certificateBlob: stored.certificate.blob, certificateName: stored.certificate.name, certificateType: stored.certificate.type, certificateSize: stored.certificate.size,
      idProofBlob: stored.idProof.blob, idProofName: stored.idProof.name, idProofType: stored.idProof.type, idProofSize: stored.idProof.size
    };
    // Write only the version this request checked. If a concurrent submission or review changed the row, the write fails instead of overwriting it.
    if (existing) await client.updateEntity(row, "Replace", { etag: existing.etag });
    else await client.createEntity(row);
    try {
      const events = await openTable("plutoevents");
      await events?.createEntity(eventRow(new Date(now), userId, undefined, "verification_submitted", details.specialty.slice(0, 60)));
    } catch { /* The submission is saved; the analytics event is optional. */ }
    return { ok: true, verification: toResponse(row) };
  } catch (error) {
    console.warn("Verification write failed", { type: error instanceof Error ? error.name : "unknown" });
    return { ok: false, reason: "failed" };
  }
}
