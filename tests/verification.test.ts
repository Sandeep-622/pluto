import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Entity = Record<string, unknown> & { partitionKey: string; rowKey: string };
const store = vi.hoisted(() => new Map<string, Map<string, Record<string, unknown>>>());
const blobs = vi.hoisted(() => new Map<string, { bytes: Uint8Array; options: unknown }>());
// Lets a test change the table between a lookup and the write that follows, the way a concurrent review or resubmission would.
const afterLookup = vi.hoisted(() => ({ run: undefined as undefined | ((rows: Map<string, Record<string, unknown>>, key: string) => void) }));
const etagCounter = vi.hoisted(() => ({ value: 0 }));

vi.mock("@azure/data-tables", () => {
  const nextEtag = () => `W/"${++etagCounter.value}"`;
  const httpError = (message: string, statusCode: number) => Object.assign(new Error(message), { statusCode });
  class FakeClient {
    constructor(private readonly name: string) {}
    private get rows() {
      if (!store.has(this.name)) store.set(this.name, new Map());
      return store.get(this.name)!;
    }
    static fromConnectionString(_connection: string, name: string) { return new FakeClient(name); }
    async createEntity(entity: Entity) {
      const key = `${entity.partitionKey}|${entity.rowKey}`;
      if (this.rows.has(key)) throw httpError("entity already exists", 409);
      this.rows.set(key, { ...entity, etag: nextEtag() });
    }
    async updateEntity(entity: Entity, mode: "Merge" | "Replace", options: { etag?: string } = {}) {
      const key = `${entity.partitionKey}|${entity.rowKey}`;
      const current = this.rows.get(key);
      if (!current) throw httpError("entity not found", 404);
      if (options.etag !== undefined && options.etag !== current.etag) throw httpError("update condition not met", 412);
      this.rows.set(key, mode === "Merge" ? { ...current, ...entity, etag: nextEtag() } : { ...entity, etag: nextEtag() });
    }
    async getEntity(partitionKey: string, rowKey: string) {
      const key = `${partitionKey}|${rowKey}`;
      const row = this.rows.get(key);
      afterLookup.run?.(this.rows, key);
      if (!row) throw httpError("entity not found", 404);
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
afterEach(() => { vi.unstubAllEnvs(); afterLookup.run = undefined; });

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

  it("does not overwrite a record that changed after it was read", async () => {
    await saveVerification(user, details, documents);
    // A reviewer marks the row verified after our read but before our write.
    afterLookup.run = (rows, key) => { rows.set(key, { ...rows.get(key), status: "verified", etag: "reviewed" }); };
    await expect(saveVerification(user, { ...details, hospital: "New Clinic" }, documents)).resolves.toEqual({ ok: false, reason: "failed" });
    expect(rows()[0]).toMatchObject({ status: "verified", hospital: "City Hospital" });
  });

  it("does not create a record over one that appeared after the lookup", async () => {
    // Another submission creates the row after we looked it up and found none.
    afterLookup.run = (rows, key) => {
      if (!rows.has(key)) rows.set(key, { partitionKey: "verification", rowKey: key.split("|")[1], userId: "other", status: "pending", etag: "other" });
    };
    await expect(saveVerification(user, details, documents)).resolves.toEqual({ ok: false, reason: "failed" });
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ userId: "other" });
  });

  it("identifies documents by content, not by name", () => {
    expect(sniffDocumentType(documents[0].bytes)).toBe("application/pdf");
    expect(sniffDocumentType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffDocumentType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffDocumentType(new TextEncoder().encode("<html>"))).toBeUndefined();
  });
});
