import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CalendarDays, ChevronLeft, ListOrdered, Users } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePagePermission } from "@emlynk/auth/next";
import { pageFromSearch, uuidSchema, type RoutePageProps } from "@emlynk/core";
import { formatRelative } from "@emlynk/ui/lib/format";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Button } from "@emlynk/ui/ui/button";
import { Card } from "@emlynk/ui/ui/card";
import { STEP_KIND_LABELS, type ApplicationStatus } from "../domain";
import { getJob } from "../server/jobs";
import { listStepApplications } from "../server/pipeline";
import { AddCandidateDialog } from "./add-candidate-dialog";
import { JobSettingsDialog } from "./job-settings-dialog";
import { JOB_STATUS } from "./labels";
import { PipelineTable } from "./pipeline-table";

const OPEN: ApplicationStatus[] = ["active", "on_hold"];
const DONE: ApplicationStatus[] = ["rejected", "withdrawn", "hired"];

/** A job's pipeline: its steps with counts, and the candidates in one step (?step=…, ?view=done for the finished ones). */
export async function JobPage({ params, searchParams }: RoutePageProps<{ org: string; jobId: string }>) {
  const [{ org, jobId }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePagePermission(org, "hiring.jobs.view");
  if (!uuidSchema.safeParse(jobId).success) notFound();
  const job = await getJob(ctx, jobId);
  if (!job) notFound();

  const base = `/${ctx.org.slug}/jobs/${job.id}`;
  const unplacedView = sp.step === "none";
  const step = unplacedView ? null : (job.steps.find((s) => s.id === sp.step) ?? job.steps[0] ?? null);
  const done = sp.view === "done";
  const page = pageFromSearch(sp);
  const canMove = can(ctx, "hiring.applications.manage");
  const list = step || unplacedView ? await listStepApplications(ctx, { jobId: job.id, stepId: step?.id ?? null, statuses: done ? DONE : OPEN, ...page }) : null;
  await connection();
  const tab = (stepId: string, view?: string) => `${base}?step=${stepId}${view ? `&view=${view}` : ""}`;
  const count = (c: Partial<Record<ApplicationStatus, number>>, of: ApplicationStatus[]) => of.reduce((n, s) => n + (c[s] ?? 0), 0);

  return (
    <>
      <Link href={`/${ctx.org.slug}/jobs`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        Jobs
      </Link>
      <PageHeader
        title={job.title}
        description={job.description || undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge {...JOB_STATUS[job.status]} />
            {can(ctx, "interviews.interviews.view") && (
              <Button variant="outline" asChild>
                <Link href={`${base}/interviews`}>
                  <CalendarDays />
                  Interviews
                </Link>
              </Button>
            )}
            {can(ctx, "hiring.jobs.manage") && (
              <>
                <Button variant="outline" asChild>
                  <Link href={`${base}/steps`}>
                    <ListOrdered />
                    Steps
                  </Link>
                </Button>
                <JobSettingsDialog org={ctx.org.slug} job={job} />
              </>
            )}
            {canMove && job.status !== "closed" && <AddCandidateDialog org={ctx.org.slug} jobId={job.id} firstStep={job.steps[0]?.name ?? null} />}
          </div>
        }
      />
      {job.steps.length === 0 && !job.unplaced ? (
        <EmptyState icon={ListOrdered} title="This job has no steps" description="Add steps so candidates have somewhere to go." />
      ) : (
        <>
          <nav aria-label="Steps" className="flex gap-2 overflow-x-auto pb-1">
            {job.steps.map((s, i) => (
              <Link
                key={s.id}
                href={tab(s.id)}
                aria-current={step?.id === s.id ? "page" : undefined}
                className="grid min-w-36 shrink-0 gap-0.5 rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border hover:bg-muted aria-[current=page]:ring-2 aria-[current=page]:ring-foreground"
              >
                <span className="text-xs text-muted-foreground">
                  {i + 1}. {STEP_KIND_LABELS[s.kind]}
                </span>
                <span className="truncate font-medium">{s.name}</span>
                <span className="font-heading text-lg font-semibold">{count(s.counts, OPEN)}</span>
              </Link>
            ))}
            {job.unplaced > 0 && (
              <Link
                href={`${base}?step=none`}
                aria-current={unplacedView ? "page" : undefined}
                className="grid min-w-36 shrink-0 gap-0.5 rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border hover:bg-muted aria-[current=page]:ring-2 aria-[current=page]:ring-foreground"
              >
                <span className="text-xs text-muted-foreground">Waiting</span>
                <span className="font-medium">Not placed</span>
                <span className="font-heading text-lg font-semibold">{job.unplaced}</span>
              </Link>
            )}
          </nav>
          {step && (
            <div className="flex flex-wrap gap-2 text-sm">
              <Link href={tab(step.id)} aria-current={!done ? "page" : undefined} className="rounded-md px-3 py-1 text-muted-foreground hover:bg-muted aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:ring-1 aria-[current=page]:ring-border">
                In progress ({count(step.counts, OPEN)})
              </Link>
              <Link href={tab(step.id, "done")} aria-current={done ? "page" : undefined} className="rounded-md px-3 py-1 text-muted-foreground hover:bg-muted aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:ring-1 aria-[current=page]:ring-border">
                Finished ({count(step.counts, DONE)})
              </Link>
            </div>
          )}
          {list && list.items.length === 0 ? (
            <EmptyState icon={Users} title={done ? "No one finished here" : "No one in this step"} description={done ? "Rejected, withdrawn and hired candidates show here." : "Move candidates here from another step."} />
          ) : (
            list && (
              <Card className="p-2">
                <PipelineTable
                  org={ctx.org.slug}
                  jobId={job.id}
                  currentStepId={step?.id ?? null}
                  steps={job.steps.map((s) => ({ id: s.id, name: s.name }))}
                  canMove={canMove && !done}
                  items={list.items.map((r) => ({ id: r.id, name: r.name, email: r.email, status: r.status, waiting: formatRelative(r.movedAt) }))}
                />
              </Card>
            )
          )}
          {list && <Pager basePath={base} cursor={page.cursor} nextCursor={list.nextCursor} params={{ step: sp.step as string | undefined, view: done ? "done" : undefined }} />}
        </>
      )}
    </>
  );
}
