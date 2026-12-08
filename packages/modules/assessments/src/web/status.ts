import type { StatusRole } from "@emlynk/ui/shell/status-badge";
import type { AssessmentStatus } from "../domain";

export const STATUS: Record<AssessmentStatus, { role: StatusRole; label: string }> = {
  draft: { role: "muted", label: "Not open" },
  live: { role: "success", label: "Live" },
  offline: { role: "neutral", label: "Offline" },
};
