import "server-only";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { enqueue } from "@emlynk/jobs";
import { emailJob, safeNotificationLink, type EmailJob } from "../../domain";

/**
 * Notify system code (service role): other modules' services and handlers call
 * these after their own access checks. Recipients must be members of `orgId`.
 */

export async function notifyPeople(input: {
  orgId: string;
  recipientIds: readonly string[];
  kind: string;
  title: string;
  body?: string;
  link?: string;
}): Promise<void> {
  if (!input.recipientIds.length) return;
  const link = safeNotificationLink(input.link);
  unwrap(
    await createServiceClient()
      .schema("notify")
      .from("notifications")
      .insert(
        [...new Set(input.recipientIds)].map((recipient_id) => ({
          organization_id: input.orgId,
          recipient_id,
          kind: input.kind,
          title: input.title,
          body: input.body ?? "",
          link,
        })),
      ),
  );
}

/** Queues an email; the worker delivers it within about a minute, with retries. */
export async function queueEmail(job: EmailJob): Promise<void> {
  await enqueue(createServiceClient(), "notify_email", emailJob.parse(job));
}

export * from "./templates";
