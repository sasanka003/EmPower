import Link from "next/link";
import { ChevronRight, ClipboardList } from "lucide-react";
import { pageFromSearch, type RoutePageProps } from "@emlynk/core";
import { requirePortalCandidate } from "@emlynk/talent";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { formatDuration, formatInZone } from "../../domain";
import { listCandidateAssessments, type PortalAssessmentState } from "../../server/system/portal";
import { PortalPager } from "./parts";

export const PORTAL_STATE: Record<PortalAssessmentState, string> = {
  open: "Ready to start",
  in_progress: "In progress",
  submitted: "Submitted",
  not_open: "Not open yet",
  closed: "Closed",
};

/** The assessments a candidate was invited to. */
export async function PortalAssessmentsPage({ params, searchParams }: RoutePageProps) {
  const [{ org: slug }, sp] = await Promise.all([params, searchParams]);
  const { org, candidate } = await requirePortalCandidate(slug, "/assessments");
  const page = pageFromSearch(sp);
  const list = await listCandidateAssessments({ orgId: org.id, candidateId: candidate.id }, page);

  return (
    <div className="grid gap-6">
      <h1 className="font-heading text-3xl font-bold text-white">Assessments</h1>
      {list.items.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No assessments yet" description={`When ${org.name} invites you to an assessment, it appears here and in your email.`} />
      ) : (
        <ul className="grid gap-3">
          {list.items.map((a) => (
            <li key={a.assessmentId}>
              <Link
                href={`/assessments/${a.assessmentId}`}
                className="flex items-center gap-4 rounded-xl border border-brand-border bg-brand-surface px-5 py-4 transition-colors hover:bg-white/10"
              >
                <div className="grid min-w-0 flex-1 gap-1">
                  <span className="truncate font-medium text-white">{a.title}</span>
                  <span className="text-sm text-brand-muted">
                    {PORTAL_STATE[a.state]}
                    {a.state === "submitted" && a.submittedAt && ` on ${formatInZone(a.submittedAt, org)}`}
                    {a.state === "in_progress" && a.deadlineAt && ` · ends ${formatInZone(a.deadlineAt, org)}`}
                    {a.state === "open" && ` · ${formatDuration(a.durationMinutes)}`}
                  </span>
                </div>
                <ChevronRight className="size-4 shrink-0 text-brand-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <PortalPager basePath="/assessments" cursor={page.cursor} nextCursor={list.nextCursor} />
    </div>
  );
}
