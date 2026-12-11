import { expect, test, type Page } from "@playwright/test";
import { APP, installGoogleStub, makeTestJwt, newRoomState, serveRoomApi, signIn } from "./room-fake";

/*
 * Accessibility behaviour of the profile and doctor verification screens: names, focus and the disabled-submit hint.
 * Copy is deliberately not asserted here so wording can change without touching these checks.
 */

async function signInAsReader(page: Page) {
  await installGoogleStub(page, makeTestJwt());
  await serveRoomApi(page, newRoomState());
  await page.route("**/api/verification", (route) => route.fulfill({ json: { status: "not_verified" } }));
  await page.goto(APP);
  await signIn(page);
}

async function openVerification(page: Page) {
  await signInAsReader(page);
  await page.locator("button.account-meta").click();
  await page.getByRole("button", { name: "Get verified" }).click();
  await expect(page.getByRole("button", { name: "Submit for verification" })).toBeVisible();
}

test("the account card is named by its visible text", async ({ page }) => {
  await signInAsReader(page);
  await expect(page.locator("button.account-meta")).toHaveAccessibleName(/Medeula Reader/);
});

test("moving between profile and verification moves focus to the screen heading", async ({ page }) => {
  await signInAsReader(page);
  await page.locator("button.account-meta").click();
  await expect(page.getByRole("heading", { level: 1, name: "Medeula Reader" })).toBeFocused();
  await page.getByRole("button", { name: "Get verified" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Doctor verification" })).toBeFocused();
});

test("submit explains the disabled state and a failed submit focuses the first problem", async ({ page }) => {
  await openVerification(page);
  const submit = page.getByRole("button", { name: "Submit for verification" });
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveAccessibleDescription("Tick the confirmation above to submit.");

  await page.locator(".consent-row input").check();
  await expect(submit).toBeEnabled();
  await expect(page.getByText("Tick the confirmation above to submit.")).toHaveCount(0);

  await submit.click();
  await expect(page.getByText("Some details need your attention.")).toBeVisible();
  await expect(page.locator("#verify-phone")).toBeFocused();
});

test("the two document uploads have distinct names", async ({ page }) => {
  await openVerification(page);
  await expect(page.getByLabel("Registration certificate, choose file")).toHaveCount(1);
  await expect(page.getByLabel("ID proof, choose file")).toHaveCount(1);
});
