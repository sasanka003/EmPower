import "server-only";
import { sendEmail } from "@emlynk/email/transport";
import { emailJob } from "../../domain";

/**
 * notify_email worker: delivers one already-rendered email. Throwing makes the
 * worker retry with backoff; a malformed message would never succeed, so it
 * throws too and ends in jobs.dead_letters after the last attempt.
 */
export default async function handle(payload: unknown): Promise<void> {
  const job = emailJob.parse(payload);
  await sendEmail({ to: job.to, subject: job.subject, html: job.html, text: job.text, replyTo: job.replyTo, attachments: job.attachments });
}
