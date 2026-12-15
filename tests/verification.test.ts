import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpRequest } from "@azure/functions";
import { createHandlers } from "@api/http";
import { createVerificationStore, isVerificationReviewer, type VerificationStore } from "@api/server/verification";
import { userIdFor } from "@api/server/analytics";
import { doctorVerificationRequestSchema, type DoctorVerificationResponse, type VerificationReviewItem } from "../src/lib/contract";

type TableClient = NonNullable<Awaited<ReturnType<NonNullable<Parameters<typeof createVerificationStore>[0]>>>>;

const validRequest = {
  fullName: "Dr Asha Rao",
  phone: "9876543210",
  registrationNumber: "KMC/12345",
  council: "karnataka",
  registrationYear: 2015,
  consent: true
};
const { consent: _consent, ...validDetails } = validRequest;
void _consent;

const reviewItem: VerificationReviewItem = {
  ...validDetails,
  council: "karnataka",
  userId: "a".repeat(32),
  email: "reader@example.com",
  status: "pending",
  submittedAt: "2026-12-01T00:00:00.000Z"
};

const store = {
  get: vi.fn(async (): Promise<DoctorVerificationResponse | undefined> => ({ status: "none" })),
  submit: vi.fn(async () => "ok" as const),
  list: vi.fn(async (): Promise<VerificationReviewItem[] | undefined> => [reviewItem]),
  decide: vi.fn(async () => "ok" as const)
} satisfies VerificationStore;
const reviewer = vi.fn((email: string) => email === "reviewer@example.com");
const verifyAuth = vi.fn(async () => ({ sub: "google-user-123", email: "reader@example.com", name: "Reader" }));
const handlers = createHandlers({
  getConfig: () => ({ CHAT_ENABLED: "true", ENABLE_WEB_SEARCH: "false", GOOGLE_CLIENT_ID: "test-google-client-id" }),
  reserveRequest: vi.fn(() => vi.fn()),
  runChat: vi.fn(),
  verifyAuth,
  verificationStore: store,
  isVerificationReviewer: reviewer
});

const origin = "http://localhost:3201";
const headers = { origin, "content-type": "application/json", authorization: "Bearer valid-test-token" };
const get = (path: string, extra: Record<string, string> = headers) => new HttpRequest({ url: `http://localhost:7071/api/${path}`, method: "GET", headers: extra });
const post = (path: string, body: unknown) => new HttpRequest({ url: `http://localhost:7071/api/${path}`, method: "POST", headers, body: { string: JSON.stringify(body) } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ALLOWED_ORIGINS", origin);
  verifyAuth.mockResolvedValue({ sub: "google-user-123", email: "reader@example.com", name: "Reader" });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("doctor verification API", () => {
  it("requires sign-in and returns only the caller's own status", async () => {
    expect((await handlers.verification(get("verification", { origin }))).status).toBe(401);
    const response = await handlers.verification(get("verification"));
    expect(response.status).toBe(200);
    expect(response.jsonBody).toEqual({ status: "none" });
    expect(store.get).toHaveBeenCalledWith({ sub: "google-user-123", email: "reader@example.com" });
  });

  it("marks reviewers on their own status and fails closed when storage cannot be read", async () => {
    verifyAuth.mockResolvedValueOnce({ sub: "google-reviewer", email: "reviewer@example.com", name: "Reviewer" });
    expect((await handlers.verification(get("verification"))).jsonBody).toEqual({ status: "none", isReviewer: true });
    store.get.mockResolvedValueOnce(undefined);
    expect((await handlers.verification(get("verification"))).status).toBe(503);
  });

  it("accepts only the five verification details plus consent", async () => {
    expect((await handlers.verification(post("verification", validRequest))).status).toBe(200);
    expect(store.submit).toHaveBeenCalledWith({ sub: "google-user-123", email: "reader@example.com" }, validDetails);

    store.submit.mockClear();
    for (const body of [
      { ...validRequest, consent: false },
      { ...validRequest, specialty: "Cardiology" },
      { ...validRequest, hospital: "City Hospital" },
      { ...validRequest, phone: "12345" },
      { ...validRequest, phone: "98765432101" },
      { ...validRequest, phone: "+91 98765 43210" },
      { ...validRequest, phone: "call me" },
      { ...validRequest, council: "atlantis" },
      { ...validRequest, registrationYear: new Date().getFullYear() + 1 },
      { ...validRequest, registrationYear: 1900 },
      { ...validRequest, registrationNumber: "<script>" },
      { ...validRequest, fullName: " " }
    ]) expect((await handlers.verification(post("verification", body))).status).toBe(400);
    expect(store.submit).not.toHaveBeenCalled();
  });

  it("maps store outcomes to clear statuses", async () => {
    store.submit.mockResolvedValueOnce("conflict" as never);
    expect((await handlers.verification(post("verification", validRequest))).status).toBe(409);
    store.submit.mockResolvedValueOnce("unavailable" as never);
    expect((await handlers.verification(post("verification", validRequest))).status).toBe(503);
    store.submit.mockResolvedValueOnce("error" as never);
    expect((await handlers.verification(post("verification", validRequest))).status).toBe(503);
  });

  it("keeps the review queue and decisions to listed reviewers", async () => {
    expect((await handlers.verificationReview(get("verification/review?status=pending"))).status).toBe(403);
    expect((await handlers.verificationReview(post("verification/review", { userId: reviewItem.userId, decision: "approve" }))).status).toBe(403);
    expect(store.list).not.toHaveBeenCalled();
    expect(store.decide).not.toHaveBeenCalled();

    verifyAuth.mockResolvedValue({ sub: "google-reviewer", email: "reviewer@example.com", name: "Reviewer" });
    const list = await handlers.verificationReview(get("verification/review?status=pending"));
    expect(list.status).toBe(200);
    expect(list.jsonBody).toEqual({ items: [reviewItem] });
    expect((await handlers.verificationReview(get("verification/review?status=none"))).status).toBe(400);

    const decided = await handlers.verificationReview(post("verification/review", { userId: reviewItem.userId, decision: "decline", note: "Number not on register" }));
    expect(decided.status).toBe(200);
    expect(store.decide).toHaveBeenCalledWith({ userId: reviewItem.userId, decision: "decline", note: "Number not on register" }, "reviewer@example.com");
    expect((await handlers.verificationReview(post("verification/review", { userId: "not-a-user", decision: "approve" }))).status).toBe(400);
    expect((await handlers.verificationReview(post("verification/review", { userId: reviewItem.userId, decision: "maybe" }))).status).toBe(400);
    store.decide.mockResolvedValueOnce("not_found" as never);
    expect((await handlers.verificationReview(post("verification/review", { userId: reviewItem.userId, decision: "approve" }))).status).toBe(404);
    store.decide.mockResolvedValueOnce("conflict" as never);
    expect((await handlers.verificationReview(post("verification/review", { userId: reviewItem.userId, decision: "approve" }))).status).toBe(409);
  });

  it("allows GET and POST preflight only", async () => {
    const preflight = (method: string) => new HttpRequest({ url: "http://localhost:7071/api/verification", method: "OPTIONS", headers: { origin, "access-control-request-method": method, "access-control-request-headers": "authorization, content-type" } });
    for (const method of ["GET", "POST"]) expect((await handlers.verification(preflight(method))).status).toBe(204);
    expect((await handlers.verification(preflight("DELETE"))).status).toBe(403);
    expect((await handlers.verificationReview(new HttpRequest({ url: "http://localhost:7071/api/verification/review", method: "DELETE", headers: { origin } }))).status).toBe(405);
  });
});

describe("reviewer allowlist", () => {
  it("matches listed emails case-insensitively and allows nobody when unset", () => {
    expect(isVerificationReviewer("reviewer@example.com")).toBe(false);
    vi.stubEnv("VERIFICATION_ADMIN_EMAILS", " Reviewer@Example.com , second@example.com");
    expect(isVerificationReviewer("reviewer@example.com")).toBe(true);
    expect(isVerificationReviewer("SECOND@example.com")).toBe(true);
    expect(isVerificationReviewer("reader@example.com")).toBe(false);
  });
});

/** An in-memory stand-in for the few TableClient calls the store makes, with etag checks like the real service. */
function fakeTable() {
  const rows = new Map<string, Record<string, unknown>>();
  let version = 0;
  const key = (pk: string, rk: string) => `${pk}|${rk}`;
  const failure = (statusCode: number) => Object.assign(new Error(`status ${statusCode}`), { statusCode });
  const client = {
    async getEntity(pk: string, rk: string) {
      const row = rows.get(key(pk, rk));
      if (!row) throw failure(404);
      return { ...row };
    },
    async createEntity(entity: Record<string, unknown>) {
      const id = key(String(entity.partitionKey), String(entity.rowKey));
      if (rows.has(id)) throw failure(409);
      rows.set(id, { ...entity, etag: `v${++version}` });
    },
    async updateEntity(entity: Record<string, unknown>, mode: "Merge" | "Replace", options?: { etag?: string }) {
      const id = key(String(entity.partitionKey), String(entity.rowKey));
      const existing = rows.get(id);
      if (!existing) throw failure(404);
      if (options?.etag && existing.etag !== options.etag) throw failure(412);
      rows.set(id, { ...(mode === "Merge" ? existing : {}), ...entity, etag: `v${++version}` });
    },
    listEntities() {
      const values = [...rows.values()];
      return (async function* () { for (const row of values) yield { ...row }; })();
    }
  };
  return { rows, client: client as unknown as TableClient };
}

describe("verification store", () => {
  const user = { sub: "google-doctor-1", email: "doctor@example.com" };
  const reviewerEmail = "reviewer@example.com";

  it("stores a pending request, blocks duplicates, and lets a declined doctor send again", async () => {
    const { client, rows } = fakeTable();
    const verifications = createVerificationStore(async () => client);
    const details = { ...validDetails, council: "karnataka" as const };
    expect(await verifications.get(user)).toEqual({ status: "none" });

    expect(await verifications.submit(user, details)).toBe("ok");
    const stored = rows.get(`verification|${userIdFor(user.sub)}`);
    expect(stored).toMatchObject({ ...details, status: "pending", userEmail: user.email, submissionCount: 1 });
    expect(Object.keys(stored ?? {}).sort()).toEqual(["consentAt", "council", "etag", "fullName", "partitionKey", "phone", "registrationNumber", "registrationYear", "rowKey", "status", "submissionCount", "submittedAt", "userEmail", "userId"]);
    expect(await verifications.submit(user, details)).toBe("conflict");
    expect(await verifications.get(user)).toMatchObject({ status: "pending", details });

    const pending = await verifications.list("pending");
    expect(pending).toHaveLength(1);
    expect(pending?.[0]).toMatchObject({ userId: userIdFor(user.sub), email: user.email, fullName: details.fullName });
    expect(await verifications.list("approved")).toHaveLength(1); // The fake ignores filters; the real query filters by status.

    expect(await verifications.decide({ userId: userIdFor(user.sub), decision: "decline", note: "Year does not match" }, reviewerEmail)).toBe("ok");
    expect(await verifications.get(user)).toMatchObject({ status: "declined", reviewNote: "Year does not match" });

    expect(await verifications.submit(user, { ...details, registrationYear: 2016 })).toBe("ok");
    const resubmitted = rows.get(`verification|${userIdFor(user.sub)}`);
    expect(resubmitted).toMatchObject({ status: "pending", registrationYear: 2016, submissionCount: 2 });
    expect(resubmitted).not.toHaveProperty("reviewNote");
    expect(resubmitted).not.toHaveProperty("reviewedBy");

    expect(await verifications.decide({ userId: userIdFor(user.sub), decision: "approve" }, reviewerEmail)).toBe("ok");
    const approved = await verifications.get(user);
    expect(approved).toMatchObject({ status: "approved" });
    expect(approved).not.toHaveProperty("reviewNote");
    expect(await verifications.submit(user, details)).toBe("conflict");
  });

  it("reports missing requests, unavailable storage and storage failures", async () => {
    const { client } = fakeTable();
    expect(await createVerificationStore(async () => client).decide({ userId: "b".repeat(32), decision: "approve" }, reviewerEmail)).toBe("not_found");

    const none = createVerificationStore(async () => undefined);
    expect(await none.get(user)).toEqual({ status: "none" });
    expect(await none.submit(user, { ...validDetails, council: "karnataka" })).toBe("unavailable");
    expect(await none.list("pending")).toEqual([]);

    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const broken = createVerificationStore(async () => { throw new Error("storage down"); });
    expect(await broken.get(user)).toBeUndefined();
    expect(await broken.submit(user, { ...validDetails, council: "karnataka" })).toBe("error");
    expect(await broken.list("pending")).toBeUndefined();
    expect(await broken.decide({ userId: "b".repeat(32), decision: "approve" }, reviewerEmail)).toBe("error");
  });
});

describe("verification request schema", () => {
  it("trims values and keeps the request to the five details", () => {
    const parsed = doctorVerificationRequestSchema.parse({ ...validRequest, fullName: "  Dr Asha Rao  ", registrationNumber: " KMC/12345 " });
    expect(parsed.fullName).toBe("Dr Asha Rao");
    expect(parsed.registrationNumber).toBe("KMC/12345");
    expect(doctorVerificationRequestSchema.safeParse({ ...validRequest, documents: [] }).success).toBe(false);
  });
});

describe("phone input", () => {
  it("keeps ten digits and drops a pasted country or trunk prefix", async () => {
    const { tenDigitPhone } = await import("../src/components/profile-page");
    expect(tenDigitPhone("98765 43210")).toBe("9876543210");
    expect(tenDigitPhone("+91 98765-43210")).toBe("9876543210");
    expect(tenDigitPhone("098765 43210")).toBe("9876543210");
    expect(tenDigitPhone("987654321099")).toBe("9876543210");
    expect(tenDigitPhone("abc123")).toBe("123");
  });
});

describe("doctor display name", () => {
  it("drops an existing Dr prefix so verified names get exactly one", async () => {
    const { splitDoctorName } = await import("../src/components/profile-page");
    expect(splitDoctorName("Asha Rao")).toBe("Asha Rao");
    expect(splitDoctorName("Dr Asha Rao")).toBe("Asha Rao");
    expect(splitDoctorName("dr. Asha Rao")).toBe("Asha Rao");
    expect(splitDoctorName("  Dr.  Asha ")).toBe("Asha");
    expect(splitDoctorName("Drew Carey")).toBe("Drew Carey");
  });
});
