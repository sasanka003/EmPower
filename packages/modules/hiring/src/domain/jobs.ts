import { z } from "zod";
import { emailSchema } from "@emlynk/core";

export const JOB_STATUSES = ["draft", "open", "closed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const APPLICATION_STATUSES = ["active", "on_hold", "rejected", "withdrawn", "hired"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  active: "Active",
  on_hold: "On hold",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  hired: "Hired",
};
/** Moves between statuses staff may make. Hired and withdrawn are final, except back to active. */
export function canSetStatus(from: ApplicationStatus, to: ApplicationStatus): boolean {
  if (from === to) return false;
  if (from === "hired" || from === "withdrawn") return to === "active";
  return true;
}

export const jobInput = z.object({
  title: z.string().trim().min(1, "Give the job a title.").max(200),
  description: z.string().trim().max(10_000).default(""),
  workflowId: z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable().default(null)),
  status: z.enum(JOB_STATUSES).default("open"),
});
export const jobUpdateInput = z.object({
  jobId: z.uuid(),
  title: z.string().trim().min(1, "Give the job a title.").max(200),
  description: z.string().trim().max(10_000).default(""),
  status: z.enum(JOB_STATUSES),
});

export const addApplicationInput = z.object({
  jobId: z.uuid(),
  firstName: z.string().trim().min(1, "Enter their first name.").max(100),
  lastName: z.string().trim().max(100).default(""),
  email: emailSchema,
});

/** Up to this many are moved at once; more go to a background job. */
export const MOVE_NOW_LIMIT = 25;
export const MOVE_MAX = 500;

const ids = z.preprocess((v) => (typeof v === "string" ? v.split(",").filter(Boolean) : v), z.array(z.uuid()).min(1, "Choose at least one candidate.").max(MOVE_MAX));

export const moveInput = z.object({
  jobId: z.uuid(),
  applicationIds: ids,
  stepId: z.uuid(),
  sendEmail: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()).default(true),
});

export const statusInput = z.object({
  jobId: z.uuid(),
  applicationIds: ids,
  status: z.enum(APPLICATION_STATUSES),
  note: z.string().trim().max(2000).default(""),
});

export const noteInput = z.object({ applicationId: z.uuid(), note: z.string().trim().min(1, "Write a note.").max(4000) });

/** Splits a long list into chunks for the bulk-move job. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
