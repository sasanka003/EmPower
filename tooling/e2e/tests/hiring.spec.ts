import { expect, test, type Page } from "@playwright/test";
import { latestEmail, runJobs, staffSignIn } from "./support";

const MAILPIT = process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:55424";
const visible = <T extends ReturnType<Page["getByText"]>>(l: T) => l.filter({ visible: true });

/** A date `days` from today as YYYY-MM-DD (far enough ahead to be in the future in any time zone). */
const dayFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** Creates a job with no workflow, for tests that only need somewhere to put candidates. */
async function bareJob(page: Page, title: string): Promise<string> {
  await page.goto("/emlynk/jobs");
  await page.getByRole("button", { name: "New job" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel("Workflow").selectOption({ label: "No workflow" });
  await dialog.getByRole("button", { name: "Create job" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  return page.url();
}

/**
 * Phase 2 exit: a job runs from start to finish. Workflow → job → candidate →
 * evaluation → interview booked by the candidate from their emailed link →
 * completed → offer → hired. Every email goes through the job queue.
 */
test("hiring: a job from start to finish", async ({ browser, page }) => {
  test.setTimeout(300_000);
  const stamp = Date.now().toString(36);
  const workflow = `E2E workflow ${stamp}`;
  const jobTitle = `E2E engineer ${stamp}`;
  const email = `applicant.${stamp}@example.test`;
  await staffSignIn(page, "owner@emlynk.local");

  // A workflow: screening (with a criterion), interview, offer.
  await page.goto("/emlynk/workflows/new");
  await page.locator("#name").fill(workflow);
  const step = (n: number) => page.locator("div[data-slot=card]").filter({ hasText: `Step ${n}` });
  await step(1).getByLabel("Name").fill("Screening");
  await step(1).getByRole("button", { name: "Add a criterion" }).click();
  await step(1).getByLabel("Criterion 1", { exact: true }).fill("Relevant experience");
  await step(1).getByLabel("Marks for criterion 1").fill("10");
  await page.getByRole("button", { name: "Add a step" }).click();
  await step(2).getByLabel("Name").fill("First interview");
  await step(2).getByLabel("Kind").selectOption("interview");
  await step(2).getByLabel("Guide for the panel").fill("Ask about a **hard bug** they fixed.");
  await page.getByRole("button", { name: "Add a step" }).click();
  await step(3).getByLabel("Name").fill("Offer");
  await step(3).getByLabel("Kind").selectOption("offer");
  await page.getByRole("button", { name: "Save workflow" }).click();
  await expect(page).toHaveURL(/\/workflows\/[0-9a-f-]{36}$/);

  // A job from it, and a candidate in the first step.
  await page.goto("/emlynk/jobs");
  await page.getByRole("button", { name: "New job" }).click();
  const newJob = page.getByRole("dialog");
  await newJob.getByLabel("Title").fill(jobTitle);
  await newJob.getByLabel("Workflow").selectOption({ label: workflow });
  await newJob.getByRole("button", { name: "Create job" }).click();
  await expect(page.getByRole("heading", { name: jobTitle })).toBeVisible();
  const jobUrl = page.url();

  await page.getByRole("button", { name: "Add a candidate" }).click();
  const add = page.getByRole("dialog");
  await add.getByLabel("First name").fill("Ada");
  await add.getByLabel("Last name").fill(`Applicant ${stamp}`);
  await add.getByLabel("Email").fill(email);
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(visible(page.getByText("Candidate added"))).toBeVisible();
  await page.getByRole("link", { name: `Ada Applicant ${stamp}` }).click();
  await expect(page.getByRole("heading", { name: `Ada Applicant ${stamp}` })).toBeVisible();
  const applicationUrl = page.url();

  // Screening: the owner evaluates against the step's criterion.
  await page.getByLabel("Relevant experience").fill("8");
  await page.getByRole("button", { name: "Save evaluation" }).click();
  await expect(visible(page.getByText("Evaluation saved: 8 / 10"))).toBeVisible();
  await expect(visible(page.getByText("Evaluated: 8 / 10"))).toBeVisible();

  // Interview slots, then the move into the interview step sends a personal link.
  await page.goto(`${jobUrl}/interviews`);
  await page.getByRole("button", { name: "Open slots" }).click();
  const slots = page.getByRole("dialog");
  await slots.getByLabel("Date", { exact: true }).fill(dayFromNow(3));
  await slots.getByLabel("First start").fill("10:00");
  await slots.getByLabel("How many").fill("2");
  await slots.getByLabel("Meeting link").fill("https://meet.example.test/e2e");
  await slots.getByRole("group", { name: "Panel" }).getByRole("checkbox").first().check();
  await slots.getByRole("button", { name: "Open slots" }).click();
  await expect(visible(page.getByText("Opened 2 slots"))).toBeVisible();

  await page.goto(applicationUrl);
  await page.getByLabel("Move to step").selectOption({ label: "First interview" });
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await expect(visible(page.getByText("Moved", { exact: true }))).toBeVisible();

  const invite = await latestEmail(page.request, email, { subject: "choose a time for your interview" });
  const link = invite.text.match(/https?:\/\/\S+\/interviews\/\S+/)?.[0];
  expect(link, "pick-a-time link in the email").toBeTruthy();

  // The candidate picks a time on the portal, without signing in.
  const candidate = await (await browser.newContext()).newPage();
  await candidate.goto(link!);
  await expect(candidate.getByRole("heading", { name: "Choose your interview time" })).toBeVisible();
  await candidate.getByRole("radio").first().check();
  await candidate.getByRole("button", { name: "Book this time" }).click();
  await expect(candidate.getByText(/You’re booked for/)).toBeVisible();
  await candidate.close();
  const booked = await latestEmail(page.request, email, { subject: "your interview on" });
  expect(booked.text).toContain("https://meet.example.test/e2e");

  // The link is used up: opening it again shows the booking, not the slots.
  const again = await (await browser.newContext()).newPage();
  await again.goto(link!);
  await expect(again.getByRole("heading", { name: /Your interview is booked|This link doesn't work any more/ })).toBeVisible();
  await again.close();

  // Staff: the interview took place.
  await page.goto(`${jobUrl}/interviews`);
  await expect(visible(page.getByText("Booked", { exact: true }))).toBeVisible();
  await page.getByRole("button", { name: `Actions for Ada Applicant ${stamp}'s interview` }).click();
  await page.getByRole("menuitem", { name: "Mark completed" }).click();
  await expect(visible(page.getByText("Marked completed"))).toBeVisible();

  // Offer, then hired; the timeline tells the whole story (interview entries arrive through events).
  await page.goto(applicationUrl);
  await page.getByLabel("Move to step").selectOption({ label: "Offer" });
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await expect(visible(page.getByText("Moved", { exact: true }))).toBeVisible();
  await page.getByRole("button", { name: "Hire", exact: true }).click();
  await expect(visible(page.getByText("Status changed"))).toBeVisible();
  await runJobs(page.request);
  await page.reload();
  await expect(visible(page.getByText("Hired", { exact: true })).first()).toBeVisible();
  const timeline = page.locator("ol");
  for (const entry of ["Added to the job", "Moved to “First interview”", "Interview link sent", /Interview booked for/, "Interview completed", "Moved to “Offer”", "Marked hired"]) {
    await expect(timeline.getByText(entry).first()).toBeVisible();
  }
});

/**
 * Phase 2 exit: the mailbox works with the tab closed. An email arrives; the
 * worker syncs it with no page open; staff shortlist one sender and reply to
 * another, close the tab, and the worker sends the reply.
 */
test("mailbox: synced and answered by the worker", async ({ browser, page, request }) => {
  test.setTimeout(240_000);
  const stamp = Date.now().toString(36);
  const jobTitle = `E2E mailbox job ${stamp}`;
  const applicant = `cv.${stamp}@example.test`;
  const other = `question.${stamp}@example.test`;
  const send = (from: string, name: string, subject: string, text: string) =>
    request.post(`${MAILPIT}/api/v1/send`, { data: { From: { Email: from, Name: name }, To: [{ Email: "careers@emlynk.local" }], Subject: subject, Text: text } });

  await staffSignIn(page, "owner@emlynk.local");
  await bareJob(page, jobTitle);
  expect((await send(applicant, `Nimal Perera ${stamp}`, `CV ${stamp}`, "Please find my CV attached.")).ok()).toBeTruthy();
  expect((await send(other, "", `Question ${stamp}`, "Do you hire interns?")).ok()).toBeTruthy();

  // Ask for a sync, then close the tab: the worker (pg_cron in production) does the rest.
  await page.goto("/emlynk/mailbox");
  await page.getByRole("button", { name: "Check careers@emlynk.local for new email now" }).click();
  await expect(visible(page.getByText(/Checking for new email/))).toBeVisible();
  await page.close();
  const staff = await (await browser.newContext()).newPage();
  await runJobs(request);

  await staffSignIn(staff, "owner@emlynk.local");
  await staff.goto("/emlynk/mailbox");
  await expect(staff.getByText(`CV ${stamp}`)).toBeVisible();
  await expect(staff.getByText(`Question ${stamp}`)).toBeVisible();

  // Shortlist the applicant into the job: they become a candidate in it.
  await staff.getByRole("link", { name: `CV ${stamp}` }).click();
  await expect(staff.getByRole("heading", { name: `CV ${stamp}` })).toBeVisible();
  await staff.getByLabel("Job to shortlist into").selectOption({ label: jobTitle });
  await staff.getByRole("button", { name: "Shortlist" }).click();
  await expect(visible(staff.getByText("Shortlisted 1"))).toBeVisible();
  await staff.getByRole("link", { name: "Open their application" }).click();
  await expect(staff.getByRole("heading", { name: `Nimal Perera ${stamp}` })).toBeVisible();

  // Reply to the question, then close the tab before it is sent.
  await staff.goto("/emlynk/mailbox");
  await staff.getByRole("link", { name: `Question ${stamp}` }).click();
  await expect(staff.getByRole("heading", { name: `Question ${stamp}` })).toBeVisible();
  await staff.getByLabel("Reply", { exact: true }).fill("Not this year, but thank you for asking.");
  await staff.getByRole("button", { name: "Send reply" }).click();
  await expect(visible(staff.getByText(/Reply queued/))).toBeVisible();
  await staff.context().close();

  const answer = await latestEmail(request, other, { subject: `Re: Question ${stamp}` });
  expect(answer.text).toContain("Not this year");

  const check = await (await browser.newContext()).newPage();
  await staffSignIn(check, "owner@emlynk.local");
  await check.goto("/emlynk/mailbox?status=replied");
  await expect(check.getByText(`Question ${stamp}`)).toBeVisible();
});
