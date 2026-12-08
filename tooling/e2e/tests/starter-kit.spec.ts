import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { invitedCandidate, startAssessment } from "./candidates";
import { PASSWORD, runJobs, staffSignIn } from "./support";

const CONSOLE = process.env.E2E_CONSOLE_URL ?? "http://console.localhost:3001";
const KIT = "Sample starter kit (tests)";
const TITLE = "Support engineer (from kit)";
const root = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * Phase 1's exit criterion: an operator applies a starter kit, the imported
 * assessment is taken, the tab is closed, the server finalizes it within 2
 * minutes of the deadline, and Gemini scores it. Needs GEMINI_API_KEY with
 * quota on the staff app.
 */
test("starter kit: import, take, finalize, AI score", async ({ browser, page }) => {
  test.setTimeout(480_000);
  execFileSync("pnpm", ["kit:load", "tooling/e2e/fixtures/sample-kit"], { cwd: root, stdio: "pipe", shell: true });

  // The operator applies the kit to EMLYNK; the worker imports each module's part.
  const operator = await (await browser.newContext()).newPage();
  await operator.goto(`${CONSOLE}/login`);
  await operator.getByLabel("Email").fill("ops@empower.local");
  await operator.getByLabel("Password").fill(PASSWORD);
  await operator.getByRole("button", { name: "Sign in" }).click();
  await operator.getByRole("link", { name: "EMLYNK", exact: true }).click();
  await operator.getByRole("button", { name: /^Apply( again)?: Sample starter kit \(tests\)$/ }).click();
  await expect(operator.getByText(/Importing into assessments, identity/)).toBeVisible();
  await expect
    .poll(
      async () => {
        await runJobs(page.request);
        await operator.reload();
        return operator.getByRole("row").filter({ hasText: KIT }).filter({ hasText: "Imported" }).count();
      },
      { timeout: 120_000, intervals: [2_000, 5_000] },
    )
    .toBe(2);

  // Staff: the kit's role and assessment are there. Publish and open it (first run only).
  await staffSignIn(page, "owner@emlynk.local");
  await page.goto("/emlynk/roles");
  await expect(page.getByText("Kit reviewer").first()).toBeVisible();
  await page.goto("/emlynk/assessments");
  await page.getByRole("link", { name: TITLE }).click();
  await expect(page.getByRole("heading", { name: TITLE })).toBeVisible();
  const publish = page.getByRole("button", { name: "Publish", exact: true });
  if (await publish.isVisible()) {
    await publish.click();
    await expect(page.getByText("Published version 1")).toBeVisible();
  }
  const open = page.getByRole("button", { name: "Open to candidates" });
  if (await open.isVisible()) await open.click();
  await expect(page.getByText("Live", { exact: true }).filter({ visible: true })).toBeVisible();

  // The candidate: the kit's picture and file came across; they answer, then close the tab.
  const stamp = Date.now().toString(36);
  const candidate = await invitedCandidate(browser, page, page.url(), stamp);
  await startAssessment(candidate, TITLE);
  const deadline = Date.now() + 60_000;
  await expect(candidate.getByRole("button", { name: /brief\.pdf/ })).toBeVisible();
  await candidate
    .getByLabel("Written answer")
    .fill("I'm sorry the export failed. I've reproduced it and our team is fixing it; I'll update you by 17:00 today with the fix or a workaround.");
  await expect(candidate.getByText("Saved", { exact: true })).toBeVisible();
  await candidate.getByRole("button", { name: "Next task" }).click();
  await candidate.getByRole("radio", { name: "Pending" }).check();
  await expect(candidate.getByText("Saved", { exact: true })).toBeVisible();
  await candidate.close();

  // Finalized by the delayed job (visible at deadline + 30 s; cron runs the worker each minute).
  await page.waitForTimeout(Math.max(0, deadline + 32_000 - Date.now()));
  await runJobs(page.request);
  expect(Date.now() - deadline).toBeLessThan(120_000);

  await page.goto("/emlynk/submissions?show=all");
  await page.getByRole("link", { name: `Grace Taker ${stamp}` }).click();
  await expect(page.getByText(/submitted when time ran out/)).toBeVisible();
  await expect(page.getByText(/^Marked automatically/)).toBeVisible();

  // Gemini scores the written task.
  await expect
    .poll(
      async () => {
        await runJobs(page.request);
        await page.reload();
        return page.getByText(/^Scored by AI/).count();
      },
      { timeout: 240_000, intervals: [5_000, 15_000] },
    )
    .toBe(1);
  await expect(page.getByText("AI failed")).toHaveCount(0);
});
