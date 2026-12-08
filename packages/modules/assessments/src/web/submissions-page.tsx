import Link from "next/link";
import { Inbox } from "lucide-react";
import { requirePageModule, requirePagePermission } from "@emlynk/auth/next";
import { firstParam, pageFromSearch, type RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { cn } from "@emlynk/ui/lib/utils";
import { Card } from "@emlynk/ui/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { formatInZone } from "../domain";
import { listSubmissions, type SubmissionFilter } from "../server/submissions";
import { formatScore, submissionStatus } from "./review-status";

const FILTERS: { key: SubmissionFilter; label: string }[] = [
  { key: "to_review", label: "To review" },
  { key: "in_progress", label: "In progress" },
  { key: "reviewed", label: "Reviewed" },
  { key: "all", label: "All" },
];

const EMPTY: Record<SubmissionFilter, string> = {
  to_review: "Nothing is waiting for review.",
  in_progress: "Nobody is taking an assessment right now.",
  reviewed: "Nothing has been marked reviewed yet.",
  all: "When candidates start an assessment, their work appears here.",
};

/** Every attempt at any assessment, newest first. */
export async function SubmissionsPage({ params, searchParams }: RoutePageProps) {
  const [{ org }, sp] = await Promise.all([params, searchParams]);
  await requirePageModule(org, "assessments");
  const ctx = await requirePagePermission(org, "assessments.submissions.view");
  const filter = FILTERS.find((f) => f.key === firstParam(sp.show))?.key ?? "to_review";
  const page = pageFromSearch(sp);
  const list = await listSubmissions(ctx, { ...page, filter });
  const base = `/${ctx.org.slug}/submissions`;

  return (
    <>
      <PageHeader title="Submissions" description="Candidates' work on your assessments, with automatic, AI and reviewers' scores." />
      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === "to_review" ? base : `${base}?show=${f.key}`}
            aria-current={f.key === filter ? "page" : undefined}
            className={cn("rounded-full px-3 py-1 text-sm", f.key === filter ? "bg-primary text-primary-foreground" : "bg-card ring-1 ring-border hover:bg-muted")}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      {list.items.length === 0 ? (
        <EmptyState icon={Inbox} title="No submissions here" description={EMPTY[filter]} />
      ) : (
        <Card className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Candidate</TableHead>
                <TableHead className="hidden md:table-cell">Assessment</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Score</TableHead>
                <TableHead className="hidden lg:table-cell">Submitted</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((s) => {
                const status = submissionStatus(s);
                return (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">
                      <Link href={`${base}/${s.id}`} className="underline-offset-4 hover:underline">
                        {s.candidateName}
                      </Link>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{s.assessmentTitle}</TableCell>
                    <TableCell>
                      <StatusBadge role={status.role} label={status.label} />
                    </TableCell>
                    <TableCell className="hidden tabular-nums sm:table-cell">{formatScore(s.totalScore, s.maxScore)}</TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">{s.submittedAt ? formatInZone(s.submittedAt, ctx.org) : "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pager basePath={base} cursor={page.cursor} nextCursor={list.nextCursor} params={{ show: filter === "to_review" ? undefined : filter }} />
    </>
  );
}
