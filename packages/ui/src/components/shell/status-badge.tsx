import { Badge } from "../ui/badge";
import { cn } from "../../lib/utils";

/** Status roles. Map each product status to one of these, not to a colour. */
export const STATUS_ROLES = {
  neutral: { className: "bg-slate-200 text-slate-700", dot: "bg-slate-400" },
  muted: { className: "bg-zinc-300 text-zinc-700", dot: "bg-zinc-500" },
  info: { className: "bg-sky-100 text-sky-800", dot: "bg-sky-500" },
  progress: { className: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500" },
  committed: { className: "bg-indigo-100 text-indigo-800", dot: "bg-indigo-500" },
  success: { className: "bg-green-100 text-green-800", dot: "bg-green-600" },
  warning: { className: "bg-amber-100 text-amber-800", dot: "bg-amber-500" },
  caution: { className: "bg-orange-100 text-orange-800", dot: "bg-orange-500" },
  cancelled: { className: "bg-rose-100 text-rose-800", dot: "bg-rose-500" },
  danger: { className: "bg-red-100 text-red-800", dot: "bg-red-500" },
  ai: { className: "bg-violet-100 text-violet-800", dot: "bg-violet-500" },
} as const;

export type StatusRole = keyof typeof STATUS_ROLES;

export function StatusBadge({ role, label, dot, className }: { role: StatusRole; label: string; dot?: boolean; className?: string }) {
  const style = STATUS_ROLES[role];
  return (
    <Badge className={cn("border-transparent", style.className, className)}>
      {dot && <span className={cn("size-1.5 rounded-full", style.dot)} aria-hidden />}
      {label}
    </Badge>
  );
}
