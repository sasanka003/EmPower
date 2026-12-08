import type { StatusRole } from "@emlynk/ui/shell/status-badge";

export const PORTAL_STATUS: Record<"none" | "invited" | "active", { role: StatusRole; label: string }> = {
  none: { role: "muted", label: "Not invited" },
  invited: { role: "info", label: "Invited" },
  active: { role: "success", label: "Active" },
};
