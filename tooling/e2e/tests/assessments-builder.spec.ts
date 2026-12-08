import { expect, test, type Page } from "@playwright/test";
import { staffSignIn } from "./support";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n");

async function pickFile(page: Page, button: ReturnType<Page["getByRole"]>, file: { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  await (await chooser).setFiles(file);
}

const saved = (page: Page) => expect(page.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();

/**
 * Staff build an assessment from nothing: a written task with a rubric and a
 * starter file, a multiple-choice question with a picture; it autosaves,
 * publishes, opens to candidates, and a second publish makes version 2.
 */
test("assessment builder: draft, autosave, publish, open", async ({ page }) => {
  const stamp = Date.now().toString(36);
  const title = `Frontend take-home ${stamp}`;

  await staffSignIn(page, "owner@emlynk.local");
  await page.goto("/emlynk/assessments");
  await page.getByRole("button", { name: "New assessment" }).click();
  await page.getByRole("dialog").getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("Add at least one task.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeDisabled();

  // A written task with a rubric point and a starter file.
  await page.getByRole("button", { name: "Written task" }).click();
  const written = page.locator("details").nth(0);
  await written.getByLabel("Title").fill("Build a sign-up form");
  await written.getByLabel("Instructions").fill("Use any framework.");
  await written.getByRole("button", { name: "Add rubric point" }).click();
  await written.getByRole("textbox", { name: "Point 1" }).fill("Validates the email address");
  await written.getByLabel("Marks").fill("5");
  await pickFile(page, written.getByRole("button", { name: "Attach a file" }), { name: "starter.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(written.getByText("starter.pdf")).toBeVisible();

  // A questions task with one multiple-choice question and a picture.
  await page.getByRole("button", { name: "Questions", exact: true }).click();
  const quiz = page.locator("details").nth(1);
  await quiz.getByLabel("Title").fill("Quick quiz");
  await quiz.getByRole("button", { name: "Multiple choice" }).click();
  await quiz.getByLabel("Prompt").fill("Which tag makes a link?");
  await quiz.getByLabel("Option 1", { exact: true }).fill("<a>");
  await quiz.getByLabel("Option 2", { exact: true }).fill("<link>");
  await quiz.getByLabel("Option 1 is correct").check();
  // The question's own picture (the first "Add picture" belongs to the instructions).
  await pickFile(page, quiz.getByRole("group", { name: "Question 1" }).getByRole("button", { name: "Add picture" }), {
    name: "diagram.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(quiz.locator("img")).toHaveCount(1);

  await saved(page);
  await expect(page.getByText("to finish before publishing")).toHaveCount(0);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published version 1")).toBeVisible();
  await expect(page.getByText(/^Version 1, published/)).toBeVisible();

  await page.getByRole("button", { name: "Open to candidates" }).click();
  // Next keeps earlier pages mounted (hidden): look only at what's on screen.
  await expect(page.getByText("Live", { exact: true }).filter({ visible: true })).toBeVisible();

  // Everything survived a reload; a change makes version 2.
  await page.reload();
  await page.getByText("Build a sign-up form").click();
  await expect(page.locator("details").nth(0).getByRole("textbox", { name: "Point 1" })).toHaveValue("Validates the email address");
  await page.locator("details").nth(0).getByLabel("Title").fill("Build a sign-up form (v2)");
  await saved(page);
  await page.getByRole("button", { name: "Publish changes" }).click();
  await expect(page.getByText("Published version 2")).toBeVisible();

  // The list shows it live at version 2.
  await page.goto("/emlynk/assessments");
  const row = page.getByRole("row", { name: new RegExp(title) });
  await expect(row.getByText("Live")).toBeVisible();
  await expect(row.getByText("Version 2")).toBeVisible();
});
