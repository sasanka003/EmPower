import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { z } from "zod";
import { logger } from "@emlynk/core";

const envSchema = z.object({
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  EMAIL_FROM: z.string().min(3).default("EMPOWER <no-reply@emlynk.com>"),
});

let cached: { transport: Transporter | null; from: string } | undefined;

function transport() {
  if (cached) return cached;
  const env = envSchema.parse(process.env);
  const t = env.SMTP_HOST
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        // Local Mailpit needs no auth; real providers do.
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? "" } : undefined,
      })
    : null;
  cached = { transport: t, from: env.EMAIL_FROM };
  return cached;
}

export type OutgoingEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  attachments?: { filename: string; content: string; contentType?: string; encoding?: "base64" }[];
};

/**
 * Sends one email. Returns false when SMTP isn't configured (logged, not an
 * error). Throws on delivery failure, so the queue retries it.
 */
export async function sendEmail(message: OutgoingEmail): Promise<boolean> {
  const { transport: t, from } = transport();
  if (!t) {
    logger.warn("smtp not configured; email skipped", { subject: message.subject });
    return false;
  }
  await t.sendMail({ from, ...message });
  return true;
}
