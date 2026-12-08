import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const PASSWORD = "empower-dev-pass";
const MAILPIT = process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:55424";
const JOBS_SECRET = process.env.JOBS_SECRET ?? "local-dev-jobs-secret";

export function portalUrl(org: string, path = "/"): string {
  return `http://${org}.careers.localhost:3000${path}`;
}

/** Signs a staff member in on the staff app. */
export async function staffSignIn(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Runs queued jobs now, the way pg_cron would each minute. */
export async function runJobs(request: APIRequestContext): Promise<void> {
  const res = await request.post("http://localhost:3000/api/jobs/run", { headers: { Authorization: `Bearer ${JOBS_SECRET}` }, timeout: 70_000 });
  expect(res.ok(), `jobs run: ${res.status()}`).toBeTruthy();
}

/** The plain-text body of the newest email to `to`, waiting for it to arrive (a worker run may first spend up to a minute on AI jobs). */
export async function latestEmail(
  request: APIRequestContext,
  to: string,
  { subject, timeout = 120_000 }: { subject?: string; timeout?: number } = {},
): Promise<{ subject: string; text: string }> {
  let found: { ID: string; Subject: string } | undefined;
  await expect
    .poll(
      async () => {
        await runJobs(request);
        const res = await request.get(`${MAILPIT}/api/v1/search`, { params: { query: `to:"${to}"${subject ? ` subject:"${subject}"` : ""}` } });
        found = (await res.json()).messages?.[0];
        return Boolean(found);
      },
      { timeout, intervals: [500, 1000, 2000] },
    )
    .toBe(true);
  const message = await (await request.get(`${MAILPIT}/api/v1/message/${found!.ID}`)).json();
  return { subject: message.Subject, text: message.Text };
}
