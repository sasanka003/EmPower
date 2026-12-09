import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePagePermission } from "@emlynk/auth/next";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { memberNames } from "@emlynk/identity";
import { Markdown } from "@emlynk/ui/shell/markdown";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { fullName } from "@emlynk/talent";
import { averagePercent, STEP_KIND_LABELS } from "../domain";
import { getApplication } from "../server/applications";
import { getJob } from "../server/jobs";
import { ApplicationActions } from "./application-actions";
import { EvaluationForm } from "./evaluation-form";
import { applicationStatus, dateFormat } from "./labels";
import { Timeline } from "./timeline";

export async function ApplicationPage({ params }: RoutePageProps<{ org: string; jobId: string; applicationId: string }>) {
  const { org, jobId, applicationId } = await params;
  const ctx = await requirePagePermission(org, "hiring.jobs.view");
  if (!uuidSchema.safeParse(jobId).success || !uuidSchema.safeParse(applicationId).success) notFound();
  const [app, job] = await Promise.all([getApplication(ctx, applicationId), getJob(ctx, jobId)]);
  if (!app || !job || app.jobId !== job.id) notFound();
  const names = await memberNames(ctx, [...app.timeline.map((e) => e.actorId ?? ""), ...app.evaluations.map((e) => e.evaluatorId)]);
  const step = job.steps.find((s) => s.id === app.stepId) ?? null;
  const evaluatedSteps = job.steps.filter((s) => s.criteria.length > 0 || app.evaluations.some((e) => e.stepId === s.id));
  const mine = step ? app.evaluations.find((e) => e.stepId === step.id && e.evaluatorId === ctx.user.id) : undefined;
  const date = dateFormat(ctx.org, true);

  return (
    <>
      <Link href={`/${ctx.org.slug}/jobs/${job.id}${step ? `?step=${step.id}` : ""}`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        {job.title}
      </Link>
      <PageHeader
        title={fullName(app.candidate)}
        description={`${app.candidate.email} · ${step ? `${step.name} (${STEP_KIND_LABELS[step.kind]})` : "Not placed"}`}
        actions={<StatusBadge {...applicationStatus(app.status)} />}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid content-start gap-6">
          {step?.guideMd && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Guide for “{step.name}”</CardTitle>
              </CardHeader>
              <CardContent>
                <Markdown>{step.guideMd}</Markdown>
              </CardContent>
            </Card>
          )}
          {step && step.criteria.length > 0 && can(ctx, "hiring.applications.evaluate") && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Your evaluation</CardTitle>
              </CardHeader>
              <CardContent>
                <EvaluationForm org={ctx.org.slug} applicationId={app.id} stepId={step.id} criteria={step.criteria} mine={mine ? { scores: mine.scores, notes: mine.notes } : null} />
              </CardContent>
            </Card>
          )}
          {evaluatedSteps.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Evaluations</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                {evaluatedSteps.map((s) => {
                  const evals = app.evaluations.filter((e) => e.stepId === s.id);
                  const avg = averagePercent(evals);
                  return (
                    <section key={s.id} className="grid gap-1" aria-label={s.name}>
                      <h3 className="flex items-center justify-between text-sm font-medium">
                        {s.name}
                        <span className="font-heading">{avg === null ? "—" : `${avg}%`}</span>
                      </h3>
                      {evals.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No one has evaluated this step yet.</p>
                      ) : (
                        <ul className="grid gap-1 text-sm">
                          {evals.map((e) => (
                            <li key={e.id} className="flex justify-between gap-2 rounded-md bg-muted px-2 py-1">
                              <span>{names.get(e.evaluatorId) ?? "A former member"}</span>
                              <span className="tabular-nums">
                                {e.total} / {e.maxTotal}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  );
                })}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <Timeline entries={app.timeline.map((e) => ({ ...e, actor: e.actorId ? (names.get(e.actorId) ?? null) : null, when: date.format(new Date(e.occurredAt)) }))} />
            </CardContent>
          </Card>
        </div>
        {can(ctx, "hiring.applications.manage") && (
          <ApplicationActions org={ctx.org.slug} jobId={job.id} applicationId={app.id} status={app.status} currentStepId={app.stepId} steps={job.steps.map((s) => ({ id: s.id, name: s.name }))} />
        )}
      </div>
    </>
  );
}
