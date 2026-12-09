import { z } from "zod";

/** A message on the notify_email queue. Rendered before queuing, so the worker only delivers. */
export const emailJob = z.object({
  orgId: z.uuid(),
  to: z.email(),
  subject: z.string().min(1).max(250),
  html: z.string().min(1).max(500_000),
  text: z.string().min(1).max(100_000),
  replyTo: z.email().optional(),
  /** Small text attachments, such as a calendar invitation (.ics). */
  attachments: z
    .array(
      z.object({
        filename: z.string().regex(/^[\w.-]{1,80}$/),
        content: z.string().max(50_000),
        contentType: z.string().max(100).optional(),
      }),
    )
    .max(3)
    .optional(),
});
export type EmailJob = z.infer<typeof emailJob>;

export const markReadInput = z.object({
  ids: z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(z.uuid()).max(100)),
  all: z.preprocess((v) => v === true || v === "true", z.boolean()).default(false),
});

/** A notification link is a path inside the org (never another site). */
export function safeNotificationLink(link: string | null | undefined): string | null {
  if (!link) return null;
  const path = link.replace(/^\/+/, "");
  return /^[a-z0-9][a-z0-9/_\-?=&.]*$/i.test(path) ? path : null;
}
export * from "./templates";
