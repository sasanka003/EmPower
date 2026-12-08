import type { StatusRole } from "@emlynk/ui/shell/status-badge";
import type { AttemptStatus, ReviewStatus } from "../domain";

/** One label and role for where a submission stands, for staff lists and pages. */
export function submissionStatus(a: { status: AttemptStatus; reviewStatus: ReviewStatus; aiFailed?: boolean }): { role: StatusRole; label: string } {
  if (a.status === "in_progress") return { role: "progress", label: "In progress" };
  if (a.reviewStatus === "pending_ai") return { role: "ai", label: "AI scoring" };
  if (a.reviewStatus === "reviewed") return { role: "success", label: "Reviewed" };
  if (a.aiFailed) return { role: "warning", label: "To review · AI failed" };
  return { role: "info", label: "To review" };
}

export function formatScore(total: number | null, max: number): string {
  return total === null ? "Not scored" : `${Math.round(total * 100) / 100} / ${Math.round(max * 100) / 100}`;
}
