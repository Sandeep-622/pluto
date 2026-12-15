import { expect, test, type Page } from "@playwright/test";
import type { DoctorVerificationResponse, VerificationReviewItem } from "../../src/lib/contract";

function makeTestJwt() {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    sub: "google-reader-1",
    email: "reader@example.com",
    name: "Medeula Reader",
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) + 3600
  })).toString("base64url");
  return `${header}.${payload}.pluto-test-sig`;
}

const details = { fullName: "Dr Medeula Reader", phone: "9876543210", registrationNumber: "KMC/12345", council: "karnataka" as const, registrationYear: 2015 };

async function signIn(page: Page) {
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page.getByText("reader@example.com").first()).toBeVisible();
}

function mockVerification(page: Page, initial: DoctorVerificationResponse) {
  const state = { current: initial, submitted: undefined as unknown };
  void page.route("**/api/verification", (route) => {
    if (route.request().method() === "POST") {
      state.submitted = route.request().postDataJSON();
      state.current = { status: "pending", details };
      return route.fulfill({ json: state.current });
    }
    return route.fulfill({ json: state.current });
  });
  return state;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((credential: string) => {
    let onCredential: ((response: { credential?: string }) => void) | undefined;
    (window as unknown as { google: unknown }).google = {
      accounts: {
        id: {
          initialize(config: { callback: (response: { credential?: string }) => void }) { onCredential = config.callback; },
          renderButton(parent: HTMLElement) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "Sign in with Google";
            button.addEventListener("click", () => onCredential?.({ credential }));
            parent.appendChild(button);
          },
          disableAutoSelect() {}
        }
      }
    };
  }, makeTestJwt());
  await page.route("**/api/health", (route) => route.fulfill({ json: { status: "ok", webAvailable: true } }));
  await page.route("**/api/profile", (route) => route.fulfill({ json: { completed: true, role: "doctor", ageBand: "25_34" } }));
  await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
});

test("a doctor opens the profile, submits the five verification details and sees the request in review", async ({ page }) => {
  const state = mockVerification(page, { status: "none" });
  await page.goto("/");
  await signIn(page);
  await expect(page.locator(".account-card .dr-prefix")).toHaveCount(0);
  await expect(page.locator(".account-card .display-name")).toHaveText("Medeula Reader");
  await expect(page.locator(".account-card").getByRole("button", { name: "Profile", exact: true })).toHaveCount(0);

  await page.locator(".account-link").click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("heading", { name: "Medeula Reader" })).toBeVisible();
  const about = page.locator(".profile-rows").first();
  await expect(about.getByText("Doctor", { exact: true })).toBeVisible();
  await expect(about.getByText("25 – 34")).toBeVisible();
  await expect(page.getByText("NOT VERIFIED")).toBeVisible();
  await expect(page.getByLabel("Your medical book question")).toHaveCount(0);

  await page.getByRole("button", { name: "Get verified" }).click();
  await expect(page).toHaveURL(/\/profile\/verification$/);
  await expect(page.getByRole("heading", { name: "Doctor verification" })).toBeVisible();
  // Only the five requested details are asked for: no specialty, hospital or documents.
  const form = page.getByRole("form", { name: "Doctor verification" });
  await expect(form.locator("input:not([type=checkbox]), select")).toHaveCount(5);
  await expect(page.getByText(/specialty|hospital|ID proof|Registration certificate/i)).toHaveCount(0);

  const submit = page.getByRole("button", { name: "Submit for verification" });
  await expect(submit).toBeDisabled();
  await expect(page.getByLabel("Full name, as registered", { exact: true })).toHaveValue("Medeula Reader");
  await page.getByLabel("Full name, as registered", { exact: true }).fill(details.fullName);
  await page.getByLabel("Phone", { exact: true }).fill("123");
  await page.getByLabel("Registration number", { exact: true }).focus();
  await expect(page.getByText("Enter a 10-digit phone number.")).toBeVisible();
  // Only digits are kept, and never more than ten.
  await page.getByLabel("Phone", { exact: true }).fill("+91 98765-43210");
  await expect(page.getByLabel("Phone", { exact: true })).toHaveValue("9876543210");
  await page.getByLabel("Phone", { exact: true }).fill("98765432109999");
  await expect(page.getByLabel("Phone", { exact: true })).toHaveValue("9876543210");
  await page.getByLabel("Phone", { exact: true }).fill(details.phone);
  await page.getByLabel("Registration number", { exact: true }).fill(details.registrationNumber);
  await page.getByLabel("Medical council", { exact: true }).selectOption("karnataka");
  await page.getByLabel("Year of registration", { exact: true }).fill("2015");
  await expect(submit).toBeDisabled();
  await page.getByRole("checkbox").check();
  await expect(submit).toBeEnabled();
  await submit.click();

  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByText("IN REVIEW")).toBeVisible();
  await expect(page.getByText("KMC/12345")).toBeVisible();
  expect(state.submitted).toEqual({ ...details, consent: true });

  // The profile survives a reload, and a pending request cannot open the form again.
  await page.reload();
  await expect(page.getByText("IN REVIEW")).toBeVisible();
  await page.goto("/profile/verification");
  await expect(page).toHaveURL(/\/profile$/);

  // Opening a conversation leaves the profile.
  await page.getByRole("button", { name: /New conversation/ }).click();
  await expect(page.getByLabel("Your medical book question")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test("an approved doctor gets an accent Dr. prefix in the sidebar and the verified card on the profile", async ({ page }) => {
  mockVerification(page, { status: "approved", details, submittedAt: "2026-12-01T00:00:00.000Z", reviewedAt: "2026-12-02T00:00:00.000Z" });
  await page.goto("/");
  await signIn(page);
  // Verified doctors get a "Dr." prefix in the accent colour, with no separate label or tick badge.
  const name = page.locator(".account-card .display-name");
  await expect(name).toHaveText(/^Dr\.\s*Medeula Reader/);
  await expect(name.locator(".dr-prefix")).toHaveText("Dr.");
  expect(await name.locator(".dr-prefix").evaluate((element) => getComputedStyle(element).color)).toBe("rgb(38, 92, 224)");
  await expect(name.locator("svg")).toHaveCount(0);
  await expect(page.getByText("Doctor", { exact: true })).toHaveCount(0);
  await page.locator(".account-link").click();
  await expect(page.getByText("VERIFIED", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Dr\.\s*Medeula Reader/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Get verified" })).toHaveCount(0);
  await expect(page.getByText("Karnataka Medical Council")).toBeVisible();
});

test("a declined doctor sees the reviewer note and can send corrected details", async ({ page }) => {
  const state = mockVerification(page, { status: "declined", details, reviewNote: "Year does not match the register." });
  await page.goto("/profile");
  await signIn(page);
  await expect(page.getByText("NOT APPROVED")).toBeVisible();
  await expect(page.getByText("Year does not match the register.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByLabel("Registration number", { exact: true })).toHaveValue("KMC/12345");
  await page.getByLabel("Year of registration", { exact: true }).fill("2016");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Submit for verification" }).click();
  await expect(page.getByText("IN REVIEW")).toBeVisible();
  expect(state.submitted).toEqual({ ...details, registrationYear: 2016, consent: true });
});

test("a reviewer approves a pending request from the review queue", async ({ page }) => {
  mockVerification(page, { status: "none", isReviewer: true });
  const item: VerificationReviewItem = { ...details, userId: "a".repeat(32), email: "doctor@example.com", status: "pending", submittedAt: "2026-12-01T10:00:00.000Z" };
  let decision: unknown;
  await page.route("**/api/verification/review**", (route) => {
    if (route.request().method() === "POST") { decision = route.request().postDataJSON(); return route.fulfill({ json: { ok: true, status: "approved" } }); }
    const status = new URL(route.request().url()).searchParams.get("status");
    return route.fulfill({ json: { items: status === "pending" ? [item] : [] } });
  });
  await page.goto("/");
  await signIn(page);
  await page.locator(".account-link").click();
  await page.getByRole("button", { name: "Review requests" }).click();
  await expect(page).toHaveURL(/\/profile\/review$/);
  await expect(page.getByRole("heading", { name: "Dr Medeula Reader" })).toBeVisible();
  await expect(page.getByText("doctor@example.com")).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("Dr Medeula Reader is now a verified doctor.")).toBeVisible();
  expect(decision).toEqual({ userId: item.userId, decision: "approve" });
  await page.getByRole("button", { name: "Declined", exact: true }).click();
  await expect(page.getByText("No declined requests.")).toBeVisible();
});

test("the review queue is not shown to non-reviewers", async ({ page }) => {
  mockVerification(page, { status: "none" });
  await page.goto("/profile/review");
  await signIn(page);
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("button", { name: "Review requests" })).toHaveCount(0);
});
