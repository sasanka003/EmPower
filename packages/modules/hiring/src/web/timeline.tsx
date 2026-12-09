import { History } from "lucide-react";
import { APPLICATION_STATUS_LABELS, type ApplicationStatus } from "../domain";

type Entry = { id: number; type: string; payload: Record<string, unknown>; actor: string | null; when: string };

function describe(e: Entry): string {
  const p = e.payload;
  switch (e.type) {
    case "created":
      return "Added to the job";
    case "moved":
      return `Moved to “${String(p.step ?? "a step")}”`;
    case "status":
      return `Marked ${APPLICATION_STATUS_LABELS[p.status as ApplicationStatus]?.toLowerCase() ?? "changed"}${p.note ? `: ${String(p.note)}` : ""}`;
    case "email":
      return `Emailed for “${String(p.step ?? "a step")}”`;
    case "evaluated":
      return `Evaluated: ${String(p.total)} / ${String(p.maxTotal)}`;
    case "note":
      return String(p.note ?? "");
    case "assessment":
      return String(p.text ?? "Assessment update");
    case "interview":
      return String(p.text ?? "Interview update");
    default:
      return e.type;
  }
}

/** An application's history, newest first. */
export function Timeline({ entries }: { entries: Entry[] }) {
  if (!entries.length) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <History className="size-4" aria-hidden />
        Nothing has happened yet.
      </p>
    );
  }
  return (
    <ol className="grid gap-3">
      {entries.map((e) => (
        <li key={e.id} className="grid gap-0.5 border-l-2 border-border pl-3 text-sm">
          <span className={e.type === "note" ? "whitespace-pre-wrap" : undefined}>{describe(e)}</span>
          <span className="text-xs text-muted-foreground">
            {e.when}
            {e.actor ? ` · ${e.actor}` : ""}
          </span>
        </li>
      ))}
    </ol>
  );
}
