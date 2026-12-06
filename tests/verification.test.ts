import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Entity = Record<string, unknown> & { partitionKey: string; rowKey: string };
const store = vi.hoisted(() => new Map<string, Map<string, Record<string, unknown>>>());
const blobs = vi.hoisted(() => new Map<string, { bytes: Uint8Array; options: unknown }>());

vi.mock("@azure/data-tables", () => {
  class FakeClient {
    constructor(private readonly name: string) {}
    private get rows() {
      if (!store.has(this.name)) store.set(this.name, new Map());
      return store.get(this.name)!;
    }
    static fromConnectionString(_connection: string, name: string) { return new FakeClient(name); }
    async createEntity(entity: Entity) { this.rows.set(`${entity.partitionKey}|${entity.rowKey}`, { ...entity }); }
    async upsertEntity(entity: Entity, mode: "Merge" | "Replace") {
      const key = `${entity.partitionKey}|${entity.rowKey}`;
      this.rows.set(key, mode === "Merge" ? { ...this.rows.get(key), ...entity } : { ...entity });
    }
    async getEntity(partitionKey: string, rowKey: string) {
      const row = this.rows.get(`${partitionKey}|${rowKey}`);
      if (!row) throw Object.assign(new Error("missing"), { statusCode: 404 });
      return { ...row };
    }
  }
  class FakeService {
    static fromConnectionString() { return new FakeService(); }
    async createTable() { /* tables are implicit in the fake */ }
  }
  return { TableClient: FakeClient, TableServiceClient: FakeService };
});

vi.mock("@azure/storage-blob", () => ({
  BlobServiceClient: {
    fromConnectionString: () => ({
      getContainerClient: (container: string) => ({
        createIfNotExists: async () => undefined,
        getBlockBlobClient: (name: string) => ({
          uploadData: async (bytes: Uint8Array, options: unknown) => { blobs.set(`${container}/${name}`, { bytes, options }); }
        })
      })
    })
  }
}));

import { userIdFor } from "@api/server/analytics";
import { getVerification, saveVerification, sniffDocumentType, type VerificationDocument } from "@api/server/verification";
import type { VerificationDetails } from "../src/lib/contract";

const user = { sub: "sub-1", email: "doctor@example.com" };
const details: VerificationDetails = {
  fullName: "Dr Asha Rao", phone: "+91 98765 43210", specialty: "Cardiology", hospital: "City Hospital",
  registrationNumber: "KMC-12345", council: "Karnataka Medical Council", registrationYear: 2015, consent: true
};
const documents: VerificationDocument[] = [
  { kind: "certificate", name: "certificate.pdf", type: "application/pdf", bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]) },
  { kind: "idProof", name: "../id.png", type: "image/png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }
];
const rows = () => [...(store.get("plutoverifications")?.values() ?? [])];

beforeEach(() => { store.clear(); blobs.clear(); vi.stubEnv("ANALYTICS_STORAGE_CONNECTION_STRING", "UseDevelopmentStorage=true"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("doctor verification storage", () => {
  it("refuses to accept submissions when no storage is configured", async () => {
    vi.stubEnv("ANALYTICS_STORAGE_CONNECTION_STRING", "");
    vi.stubEnv("AzureWebJobsStorage", "");
    await expect(getVerification(user)).resolves.toEqual({ status: "not_verified" });
    await expect(saveVerification(user, details, documents)).resolves.toEqual({ ok: false, reason: "unavailable" });
  });

  it("stores details in the table and documents as private blobs", async () => {
    const result = await saveVerification(user, details, documents);
    expect(result).toMatchObject({ ok: true, verification: { status: "pending", details: { council: "Karnataka Medical Council", registrationYear: 2015 } } });
    const userId = userIdFor(user.sub);
    const [row] = rows();
    expect(row).toMatchObject({
      partitionKey: "verification", rowKey: userId, userEmail: user.email, status: "pending", submissionCount: 1,
      fullName: "Dr Asha Rao", certificateType: "application/pdf", idProofName: ".._id.png", idProofSize: 8
    });
    expect(row).not.toHaveProperty("consent");
    expect(typeof row.consentAt).toBe("string");
    expect([...blobs.keys()].every((name) => name.startsWith(`pluto-verification-docs/${userId}/`))).toBe(true);
    expect(row.certificateBlob).toMatch(/\/certificate\.pdf$/);
    expect(await getVerification(user)).toMatchObject({ status: "pending", details: { hospital: "City Hospital" } });
    expect(JSON.stringify(await getVerification(user))).not.toContain("Blob");
  });

  it("allows resubmission until verified, then locks the record", async () => {
    await saveVerification(user, details, documents);
    store.get("plutoverifications")!.forEach((row) => { row.status = "rejected"; row.reviewNote = "Certificate unreadable"; });
    expect(await getVerification(user)).toMatchObject({ status: "rejected", reviewNote: "Certificate unreadable" });
    await saveVerification(user, { ...details, hospital: "New Clinic" }, documents);
    expect(rows()[0]).toMatchObject({ status: "pending", hospital: "New Clinic", submissionCount: 2 });
    expect(rows()[0]).not.toHaveProperty("reviewNote");
    store.get("plutoverifications")!.forEach((row) => { row.status = "verified"; });
    await expect(saveVerification(user, details, documents)).resolves.toEqual({ ok: false, reason: "already_verified" });
  });

  it("identifies documents by content, not by name", () => {
    expect(sniffDocumentType(documents[0].bytes)).toBe("application/pdf");
    expect(sniffDocumentType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffDocumentType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffDocumentType(new TextEncoder().encode("<html>"))).toBeUndefined();
  });
});
