import { expect, test } from "@playwright/test";
import { latestEmail, portalUrl, staffSignIn } from "./support";

/**
 * Staff add a candidate and invite them; the candidate follows the emailed
 * link, chooses a password, lands in the portal, and can sign in again.
 */
test("candidate portal: invite, activate, sign in", async ({ browser, page, request }) => {
  const stamp = Date.now().toString(36);
  const email = `ada.${stamp}@example.test`;
  const password = `portal-pass-${stamp}`;

  // Staff side.
  await staffSignIn(page, "owner@emlynk.local");
  await page.goto("/emlynk/talent");
  await page.getByRole("button", { name: "Add candidate" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("First name").fill("Ada");
  await dialog.getByLabel("Last name").fill(`Tester ${stamp}`);
  await dialog.getByLabel("Email").fill(`  ${email.toUpperCase()} `);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page).toHaveURL(/\/emlynk\/talent\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: `Ada Tester ${stamp}` })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: email })).toBeVisible(); // trimmed and lowercased

  await page.getByRole("button", { name: "Invite to portal" }).click();
  await expect(page.getByText("Email sent")).toBeVisible();
  await expect(page.getByRole("button", { name: "Resend invitation" })).toBeVisible();

  // The invitation.
  const mail = await latestEmail(request, email);
  expect(mail.subject).toContain("EMLYNK");
  const link = mail.text.match(/https?:\/\/emlynk\.careers\.localhost:3000\/activate\/[A-Za-z0-9_-]+/)?.[0];
  expect(link, mail.text).toBeTruthy();

  // Candidate side, in a separate browser profile.
  const candidate = await (await browser.newContext()).newPage();
  await candidate.goto(link!);
  await expect(candidate.getByText("Welcome, Ada")).toBeVisible();
  await candidate.getByLabel("Password", { exact: true }).fill(password);
  await candidate.getByLabel("Confirm password").fill(password);
  await candidate.getByRole("button", { name: "Create account" }).click();
  await expect(candidate.getByRole("heading", { name: "Hi Ada" })).toBeVisible();

  // The link works once.
  const again = await (await browser.newContext()).newPage();
  await again.goto(link!);
  await expect(again).toHaveURL(/\/login\?link=expired/);

  // Sign out, then back in with the new password.
  await candidate.getByRole("button", { name: /sign out/i }).click();
  await expect(candidate).toHaveURL(/\/login/);
  // Next keeps the activate page mounted (hidden) for back/forward: match only what's on screen.
  await candidate.getByLabel("Email").filter({ visible: true }).fill(email);
  await candidate.getByLabel("Password", { exact: true }).filter({ visible: true }).fill(password);
  await candidate.getByRole("button", { name: "Sign in" }).click();
  await expect(candidate.getByRole("heading", { name: "Hi Ada" })).toBeVisible();

  // Staff now see the account as active.
  await page.reload();
  await expect(page.getByRole("button", { name: "Email a sign-in link" })).toBeVisible();
});

test("portal is not found for an organization without talent", async ({ page }) => {
  await page.goto(portalUrl("acme", "/login"));
  await expect(page.getByText("This page could not be found")).toBeVisible();
});
