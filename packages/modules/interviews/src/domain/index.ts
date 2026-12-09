import { z } from "zod";
import { zonedToUtc } from "./time";

export * from "./ics";
export * from "./time";

export const PICK_PURPOSE = "interviews.pick";
export const PICK_DAYS = 14;

export const INTERVIEW_STATUSES = ["awaiting_selection", "scheduled", "completed", "no_show", "cancelled"] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];
export const INTERVIEW_STATUS_LABELS: Record<InterviewStatus, string> = {
  awaiting_selection: "Awaiting a time",
  scheduled: "Scheduled",
  completed: "Completed",
  no_show: "No-show",
  cancelled: "Cancelled",
};
export type InterviewMode = "in_person" | "online";

const ids = z.preprocess((v) => (v === undefined || v === "" ? [] : Array.isArray(v) ? v : [v]), z.array(z.uuid()).max(10));
const optionalId = z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable().default(null));

/** Open slots, back to back from a start time: e.g. 4 × 45 minutes from 09:00. */
export const slotsInput = z
  .object({
    jobId: z.uuid(),
    stepId: optionalId,
    date: z.iso.date({ error: "Choose a date." }),
    start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a start time."),
    durationMinutes: z.coerce.number().int().min(10).max(480),
    gapMinutes: z.coerce.number().int().min(0).max(120).default(0),
    count: z.coerce.number().int().min(1, "Make at least one slot.").max(16, "Make at most 16 slots at a time."),
    mode: z.enum(["in_person", "online"]),
    location: z.string().trim().max(500).default(""),
    meetingUrl: z.string().trim().max(1000).default(""),
    instructions: z.string().trim().max(2000).default(""),
    panel: ids,
  })
  .superRefine((s, ctx) => {
    if (s.mode === "in_person" && !s.location) ctx.addIssue({ code: "custom", path: ["location"], message: "Say where the interview is." });
    if (s.mode === "online" && !/^https:\/\//.test(s.meetingUrl)) ctx.addIssue({ code: "custom", path: ["meetingUrl"], message: "Paste the meeting link (https://…)." });
  });

/** The start and end of each slot `slotsInput` asks for, in UTC. */
export function slotTimes(input: Pick<z.output<typeof slotsInput>, "date" | "start" | "durationMinutes" | "gapMinutes" | "count">, timeZone: string) {
  const first = zonedToUtc(input.date, input.start, timeZone).getTime();
  const step = (input.durationMinutes + input.gapMinutes) * 60_000;
  return Array.from({ length: input.count }, (_, i) => ({
    startsAt: new Date(first + i * step).toISOString(),
    endsAt: new Date(first + i * step + input.durationMinutes * 60_000).toISOString(),
  }));
}

export const slotRef = z.object({ slotId: z.uuid() });
export const interviewRef = z.object({ interviewId: z.uuid() });
export const outcomeInput = z.object({ interviewId: z.uuid(), status: z.enum(["completed", "no_show"]), notes: z.string().trim().max(4000).default("") });
export const pickInput = z.object({ token: z.string().min(40).max(64), slotId: z.uuid() });

/** Statuses staff may set after a scheduled interview. */
export const canRecordOutcome = (status: InterviewStatus) => status === "scheduled";
export const isOpen = (status: InterviewStatus) => status === "awaiting_selection" || status === "scheduled";
