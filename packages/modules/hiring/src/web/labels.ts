import type { StatusRole } from "@emlynk/ui/shell/status-badge";
import { APPLICATION_STATUS_LABELS, type ApplicationStatus, type JobStatus } from "../domain";

export const JOB_STATUS: Record<JobStatus, { role: StatusRole; label: string }> = {
  draft: { role: "neutral", label: "Draft" },
  open: { role: "progress", label: "Open" },
  closed: { role: "muted", label: "Closed" },
};

const APPLICATION_ROLES: Record<ApplicationStatus, StatusRole> = { active: "info", on_hold: "warning", rejected: "cancelled", withdrawn: "muted", hired: "success" };
export const applicationStatus = (s: ApplicationStatus) => ({ role: APPLICATION_ROLES[s], label: APPLICATION_STATUS_LABELS[s] });

/** Dates in the organization's zone and locale, 24-hour. */
export function dateFormat(org: { locale: string; timeZone: string }, withTime = false) {
  return new Intl.DateTimeFormat(org.locale, { dateStyle: "medium", ...(withTime ? { timeStyle: "short", hourCycle: "h23" } : {}), timeZone: org.timeZone });
}
