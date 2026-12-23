import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { caseFixture, caseOwner, fixtureCaseServices } from "./fixtures/cases";

describe("original OCR without original application storage", () => {
  it("returns original OCR transiently, saves no source/text, and reserves both OCR passes once", async () => {
    const raw = "Patient name: Example Person\nHb 8.5 g/dL";
    const model = vi.fn(fixtureCaseServices.model), web = vi.fn(fixtureCaseServices.web);
    const submit = vi.fn(fixtureCaseServices.submitOcr), remove = vi.fn(fixtureCaseServices.deleteOcr);
    const f = caseFixture({
      model, web, submitOcr: submit, deleteOcr: remove,
      pollOcr: async (...args) => (await fixtureCaseServices.pollOcr(...args))!.map((page) => ({ ...page, text: raw }))
    });
    const id = randomUUID(), fileId = randomUUID();
    await f.store.create(caseOwner, id, true);
    const preview = await f.service.previewForRedaction(id, caseOwner, fileId, Buffer.from("synthetic original"));
    expect(preview.pages[0].text).toBe(raw);
    expect(f.backend.blobs.size).toBe(0);
    expect(JSON.stringify([...f.backend.records.values()])).not.toContain("Example Person");
    expect(f.backend.queued).toEqual([]);
    expect(model).not.toHaveBeenCalled(); expect(web).not.toHaveBeenCalled();
    expect(submit).toHaveBeenCalledTimes(1); expect(remove).toHaveBeenCalledTimes(1);
    expect(f.backend.reservations.size).toBe(1);
    await expect(f.service.upload(id, caseOwner, fileId, Buffer.from("redacted copy"))).rejects.toThrow("Review every source");
    await f.service.upload(id, caseOwner, fileId, Buffer.from("redacted copy"), true);
    await f.service.startOcr(id, caseOwner, randomUUID());
    expect(f.backend.reservations.size).toBe(1);
    expect((await f.backend.get(id))!.record.allowance!.ocrPages).toBe(1);
  });
  it("rejects uncertain or duplicate original OCR attempts instead of resubmitting them", async () => {
    const submit = vi.fn(async () => { throw new Error("Uncertain provider response"); });
    const f = caseFixture({ submitOcr: submit }), id = randomUUID(), fileId = randomUUID();
    await f.store.create(caseOwner, id, true);
    await expect(f.service.previewForRedaction(id, caseOwner, fileId, Buffer.from("synthetic original"))).rejects.toThrow("Uncertain");
    await expect(f.service.previewForRedaction(id, caseOwner, fileId, Buffer.from("synthetic original"))).rejects.toThrow("already started");
    expect(submit).toHaveBeenCalledTimes(1); expect(f.backend.blobs.size).toBe(0); expect(f.backend.slot).toBeUndefined();
  });
  it("does not bypass limits, owner authorization or the two-pass allowance before submitting OCR", async () => {
    const submit = vi.fn(fixtureCaseServices.submitOcr);
    const f = caseFixture({ submitOcr: submit, validateFile: async (bytes) => ({
      ...await fixtureCaseServices.validateFile(bytes), kind: "pdf", mime: "application/pdf", pages: 10
    }) });
    const id = randomUUID();
    await f.store.create(caseOwner, id, true);
    await expect(f.service.previewForRedaction(id, { id: "outsider", reviewer: false }, randomUUID(), Buffer.from("pdf"))).rejects.toThrow("uploader");
    await expect(f.service.previewForRedaction(id, caseOwner, randomUUID(), Buffer.from("pdf"))).rejects.toThrow("Both original");
    expect(submit).not.toHaveBeenCalled(); expect(f.backend.slot).toBeUndefined(); expect(f.backend.blobs.size).toBe(0);
  });
  it("retains provider cleanup tasks when cleanup fails without retaining raw OCR or holding the global slot", async () => {
    const f = caseFixture({ deleteOcr: async () => { throw new Error("Provider unavailable"); } }), id = randomUUID();
    await f.store.create(caseOwner, id, true);
    await f.service.previewForRedaction(id, caseOwner, randomUUID(), Buffer.from("synthetic original"));
    expect((await f.backend.get(id))!.record.pendingOcr).toHaveLength(1);
    expect(f.backend.slot).toBeUndefined(); expect(f.backend.blobs.size).toBe(0);
    f.service.services.deleteOcr = fixtureCaseServices.deleteOcr;
    await f.service.maintenance();
    expect((await f.backend.get(id))!.record.pendingOcr).toEqual([]);
  });
  it("releases the slot even when cleanup credentials are unavailable", async () => {
    const f = caseFixture({ ocrCredentials: () => { throw new Error("Configuration unavailable"); } }), id = randomUUID();
    await f.store.create(caseOwner, id, true);
    await f.service.previewForRedaction(id, caseOwner, randomUUID(), Buffer.from("synthetic original"));
    expect(f.backend.slot).toBeUndefined();
    const record = (await f.backend.get(id))!.record;
    expect(record.redactionFlight).toBeUndefined(); expect(record.pendingOcr).toHaveLength(1);
    expect(f.backend.blobs.size).toBe(0);
  });
  it("recovers expired preview intent without repeating OCR and preserves active preview operations", async () => {
    const remove = vi.fn(fixtureCaseServices.deleteOcr), submit = vi.fn(fixtureCaseServices.submitOcr);
    const f = caseFixture({ deleteOcr: remove, submitOcr: submit }), id = randomUUID(), fileId = randomUUID();
    await f.store.create(caseOwner, id, true);
    const operation = await fixtureCaseServices.submitOcr(new Uint8Array(), {
      id: fileId, kind: "photo", mime: "image/png", bytes: 1, sha256: "a".repeat(64), pages: 1
    }, fixtureCaseServices.providers(), AbortSignal.timeout(1000));
    await f.store.mutate(id, (record) => {
      record.redactionFlight = { fileId, leaseId: randomUUID(), until: f.store.now() + 200_000, operationUrl: operation };
      record.redactionSources = [{ state: "started", file: { id: fileId, kind: "photo", mime: "image/png", bytes: 1, sha256: "a".repeat(64), pages: 1 } }];
      record.pendingOcr = [operation];
    });
    await f.service.maintenance();
    expect(remove).not.toHaveBeenCalled();
    f.advance(201_000); await f.service.maintenance();
    const record = (await f.backend.get(id))!.record;
    expect(record.redactionFlight).toBeUndefined(); expect(record.redactionSources![0].state).toBe("failed");
    expect(record.pendingOcr).toEqual([]); expect(submit).not.toHaveBeenCalled(); expect(remove).toHaveBeenCalledTimes(1);
    await expect(f.service.previewForRedaction(id, caseOwner, fileId, Buffer.from("synthetic original"))).rejects.toThrow("already started");
  });
  it.each(["deletion", "expiry", "pause"] as const)("suppresses original OCR output after %s during provider cleanup", async (change) => {
    const f = caseFixture(), id = randomUUID();
    await f.store.create(caseOwner, id, true);
    f.service.services.deleteOcr = async () => {
      if (change === "deletion") await f.store.remove(id, caseOwner);
      else if (change === "expiry") f.advance(31 * 86400_000);
      else f.service.services.enabled = () => false;
    };
    await expect(f.service.previewForRedaction(id, caseOwner, randomUUID(), Buffer.from("synthetic original"))).rejects.toThrow();
    expect(f.backend.blobs.size).toBe(0); expect(f.backend.slot).toBeUndefined();
  });
  it("does not persist residual identifying OCR from an approved copy or send it to the reasoning model", async () => {
    const model = vi.fn(fixtureCaseServices.model), f = caseFixture({ model }), id = randomUUID(), fileId = randomUUID();
    await f.store.create(caseOwner, id, true);
    await f.service.previewForRedaction(id, caseOwner, fileId, Buffer.from("synthetic original"));
    await f.service.upload(id, caseOwner, fileId, Buffer.from("reviewed copy"), true);
    f.service.services.pollOcr = async (...args) => (await fixtureCaseServices.pollOcr(...args))!.map((page) => ({ ...page, text: "Patient name: Example Person" }));
    await f.ocr(id);
    expect((await f.backend.get(id))!.record.status).toBe("failed");
    expect([...f.backend.blobs.keys()].some((key) => key.includes("/ocr/"))).toBe(false);
    expect(model).not.toHaveBeenCalled();
  });
});
