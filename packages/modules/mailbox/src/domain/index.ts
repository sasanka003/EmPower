import { z } from "zod";
import { emailSchema } from "@emlynk/core";

export const MESSAGE_STATUSES = ["new", "shortlisted", "rejected", "replied", "archived"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
export const MESSAGE_STATUS_LABELS: Record<MessageStatus, string> = { new: "New", shortlisted: "Shortlisted", rejected: "Rejected", replied: "Replied", archived: "Archived" };
export const PROVIDERS = ["mailpit", "zoho"] as const;
export type ProviderKey = (typeof PROVIDERS)[number];

const ids = z.preprocess((v) => (typeof v === "string" ? v.split(",").filter(Boolean) : v), z.array(z.uuid()).min(1, "Choose at least one email.").max(100));
const optionalId = z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable().default(null));
const checkbox = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());

export const shortlistInput = z.object({ messageIds: ids, jobId: z.uuid({ error: "Choose a job." }), sendEmail: checkbox.default(true) });
/** Rejecting can answer with a template (e.g. "Thank you for applying"). */
export const rejectInput = z.object({ messageIds: ids, templateId: optionalId });
export const archiveInput = z.object({ messageIds: ids });
export const replyInput = z
  .object({
    messageId: z.uuid(),
    templateId: optionalId,
    subject: z.string().trim().max(1000).default(""),
    body: z.string().trim().max(20_000).default(""),
  })
  .refine((r) => r.templateId || r.body, { path: ["body"], message: "Write a reply or choose a template." });
export const accountInput = z.object({ provider: z.enum(PROVIDERS), address: emailSchema, sendPerMinute: z.coerce.number().int().min(1).max(120).default(20) });
export const accountRef = z.object({ accountId: z.uuid() });
export const accountToggle = z.object({ accountId: z.uuid(), enabled: checkbox });

/** Splits "Jane Q. Perera" into first and rest; falls back to the address's local part. */
export function senderName(name: string, email: string): { firstName: string; lastName: string } {
  const clean = name.replace(/["<>]/g, "").replace(/\s+/g, " ").trim();
  if (clean && !clean.includes("@")) {
    const [first, ...rest] = clean.split(" ");
    return { firstName: first!.slice(0, 100), lastName: rest.join(" ").slice(0, 100) };
  }
  const local = email.split("@")[0] ?? "there";
  const word = local.split(/[._+-]/).find(Boolean) ?? local;
  return { firstName: (word.charAt(0).toUpperCase() + word.slice(1)).slice(0, 100), lastName: "" };
}

/** "Re: " once. */
export const replySubject = (subject: string) => (/^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim() || "your email"}`).slice(0, 1000);

/**
 * How long to hold a new reply so the account sends at most `perMinute`:
 * `waiting` replies are already queued for the coming minutes.
 */
export function sendDelaySeconds(waiting: number, perMinute: number): number {
  return Math.floor(waiting / Math.max(1, perMinute)) * 60;
}

/** A short preview of an email's text. */
export function snippetOf(text: string, max = 200): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}
