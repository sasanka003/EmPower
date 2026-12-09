import type { StatusRole } from "@emlynk/ui/shell/status-badge";
import { INTERVIEW_STATUS_LABELS, type InterviewStatus } from "../domain";

const ROLES: Record<InterviewStatus, StatusRole> = { awaiting_selection: "warning", scheduled: "committed", completed: "success", no_show: "cancelled", cancelled: "muted" };
export const interviewStatus = (s: InterviewStatus) => ({ role: ROLES[s], label: INTERVIEW_STATUS_LABELS[s] });
