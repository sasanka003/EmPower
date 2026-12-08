import { expect, test, type Page } from "@playwright/test";
import { invitedCandidate, startAssessment } from "./candidates";
import { latestEmail, runJobs, staffSignIn } from "./support";

const saved = (page: Page) => expect(page.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();

/** Builds, publishes and opens an assessment: a written task and a one-question quiz. Returns its URL. */
async function liveAssessment(page: Page, title: string, minutes: number): Promise<string> {
  await page.goto("/emlynk/assessments");
  await page.getByRole("button", { name: "New assessment" }).click();
  await page.getByRole("dialog").getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByLabel("Guidelines").fill("Work **alone**. Any framework is fine.");
  await page.getByLabel("Time allowed (minutes)").fill(String(minutes));

  await page.getByRole("button", { name: "Written task" }).click();
  const written = page.locator("details").nth(0);
  await written.getByLabel("Title").fill("Explain your approach");
  await written.getByRole("button", { name: "Add rubric point" }).click();
  await written.getByRole("textbox", { name: "Point 1" }).fill("Mentions validation");
  await written.getByLabel("Marks").fill("5");

  await page.getByRole("button", { name: "Questions", exact: true }).click();
  const quiz = page.locator("details").nth(1);
  await quiz.getByLabel("Title").fill("Quick quiz");
  await quiz.getByRole("button", { name: "Multiple choice" }).click();
  await quiz.getByLabel("Prompt").fill("Which tag makes a link?");
  await quiz.getByLabel("Option 1", { exact: true }).fill("<a>");
  await quiz.getByLabel("Option 2", { exact: true }).fill("<link>");
  await quiz.getByLabel("Option 1 is correct").check();

  await saved(page);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published version 1")).toBeVisible();
  await page.getByRole("button", { name: "Open to candidates" }).click();
  await expect(page.getByText("Live", { exact: true }).filter({ visible: true })).toBeVisible();
  return page.url();
}

/**
 * The candidate surface from end to end: invited, takes it, submits; the
 * multiple choice is marked at once, a reviewer scores the written task.
 */
test("assessment: invite, take, submit, review", async ({ browser, page }) => {
  // With GEMINI_API_KEY set, worker runs also call Gemini, which can take most of a minute each.
  test.setTimeout(300_000);
  const stamp = Date.now().toString(36);
  const title = `Taking test ${stamp}`;
  await staffSignIn(page, "owner@emlynk.local");
  const url = await liveAssessment(page, title, 30);
  const candidate = await invitedCandidate(browser, page, url, stamp);
  await startAssessment(candidate, title);

  await candidate.getByLabel("Written answer").fill("I would validate the email on both sides.");
  await expect(candidate.getByText("Saved", { exact: true })).toBeVisible();
  await candidate.getByRole("button", { name: "Next task" }).click();
  await candidate.getByRole("radio", { name: "<a>" }).check();
  await expect(candidate.getByText("Saved", { exact: true })).toBeVisible();

  // Answers survive a reload.
  await candidate.reload();
  await expect(candidate.getByLabel("Written answer")).toHaveValue("I would validate the email on both sides.");

  await candidate.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(candidate.getByText("Every task has an answer.")).toBeVisible();
  await candidate.getByRole("button", { name: "Submit now" }).click();
  await expect(candidate.getByRole("heading", { name: "Submitted" })).toBeVisible();

  await latestEmail(page.request, `taker.${stamp}@example.test`, { subject: "we received your assessment" });

  // Staff: multiple choice marked automatically, the written task scored by a reviewer (over AI, if it ran).
  await page.goto("/emlynk/submissions?show=all");
  await page.getByRole("link", { name: `Grace Taker ${stamp}` }).click();
  await expect(page.getByText("1 / 1", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/^Marked automatically/)).toBeVisible();
  const written = page.locator("form").filter({ has: page.getByLabel("Mentions validation", { exact: true }) });
  await written.getByLabel("Mentions validation", { exact: true }).fill("4");
  await written.getByRole("button", { name: "Save score" }).click();
  await expect(page.getByText("Score saved: 4 / 5")).toBeVisible();
  await expect(page.getByText("5 / 6", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Mark reviewed" }).click();
  await expect(page.getByText("Reviewed", { exact: true }).filter({ visible: true })).toBeVisible();
});

/** Nobody presses Submit: the delayed finalize job submits the saved work within 2 minutes of the deadline. */
test("assessment: finalized after the deadline without the browser", async ({ browser, page }) => {
  test.setTimeout(300_000);
  const stamp = Date.now().toString(36);
  const title = `Deadline test ${stamp}`;
  await staffSignIn(page, "owner@emlynk.local");
  const url = await liveAssessment(page, title, 1);
  const candidate = await invitedCandidate(browser, page, url, stamp);
  await startAssessment(candidate, title);
  await candidate.getByLabel("Written answer").fill("Saved before time ran out.");
  await expect(candidate.getByText("Saved", { exact: true })).toBeVisible();
  const deadline = Date.now() + 60_000;
  await candidate.close(); // the tab is gone: only the server can finish it

  // The job becomes visible at the deadline plus 30 seconds; cron would run the worker within the next minute.
  await page.waitForTimeout(Math.max(0, deadline + 32_000 - Date.now()));
  await runJobs(page.request);
  expect(Date.now() - deadline).toBeLessThan(120_000);

  await page.goto("/emlynk/submissions?show=all");
  const row = page.getByRole("row", { name: new RegExp(`Grace Taker ${stamp}`) });
  // "AI scoring" first when GEMINI_API_KEY is set.
  await expect(row.getByText(/To review|AI scoring/)).toBeVisible();
  await row.getByRole("link").click();
  await expect(page.getByText(/submitted when time ran out/)).toBeVisible();
  await expect(page.getByText("Saved before time ran out.")).toBeVisible();
});
