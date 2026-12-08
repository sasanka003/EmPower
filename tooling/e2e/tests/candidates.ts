import { expect, type Browser, type Page } from "@playwright/test";
import { latestEmail } from "./support";

/** Invites a new person from the assessment's Candidates page; they set a password and land in the portal. */
export async function invitedCandidate(browser: Browser, page: Page, assessmentUrl: string, stamp: string): Promise<Page> {
  const email = `taker.${stamp}@example.test`;
  await page.goto(`${assessmentUrl}/candidates`);
  await page.getByRole("button", { name: "Invite a candidate" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("First name").fill("Grace");
  await dialog.getByLabel("Last name").fill(`Taker ${stamp}`);
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText("Invitation sent", { exact: true })).toBeVisible();
  await expect(page.getByText(`Grace Taker ${stamp}`, { exact: true })).toBeVisible();

  const mail = await latestEmail(page.request, email);
  expect(mail.text).toContain("You're invited to take");
  const link = mail.text.match(/https?:\/\/emlynk\.careers\.localhost:3000\/activate\/[A-Za-z0-9_-]+/)![0];
  const candidate = await (await browser.newContext()).newPage();
  await candidate.goto(link);
  await candidate.getByLabel("Password", { exact: true }).fill(`taker-pass-${stamp}`);
  await candidate.getByLabel("Confirm password").fill(`taker-pass-${stamp}`);
  await candidate.getByRole("button", { name: "Create account" }).click();
  await expect(candidate.getByRole("heading", { name: "Hi Grace" })).toBeVisible();
  return candidate;
}

export async function startAssessment(candidate: Page, title: string) {
  await candidate.getByRole("link", { name: "Assessments" }).first().click();
  await candidate.getByRole("link", { name: title, exact: false }).first().click();
  await expect(candidate.getByRole("heading", { name: title })).toBeVisible();
  await expect(candidate.locator("strong", { hasText: "alone" })).toBeVisible(); // guidelines rendered as markdown
  await candidate.getByLabel(/read the guidelines/).check();
  await candidate.getByRole("button", { name: "Start the assessment" }).click();
  await expect(candidate.getByRole("timer")).toBeVisible();
}
