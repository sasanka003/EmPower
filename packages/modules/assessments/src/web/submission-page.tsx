import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ShieldAlert } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePageModule, requirePagePermission } from "@emlynk/auth/next";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { Markdown } from "@emlynk/ui/shell/markdown";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { formatInZone, formatMarks, scoringPoints } from "../domain";
import { effectiveEvaluation, getSubmission, type Submission } from "../server/submissions";
import { formatScore, submissionStatus } from "./review-status";
import { ReviewActions, ResponseFiles } from "./review-actions";
import { ScoreForm } from "./score-form";

const SOURCE = { auto: "Marked automatically", ai: "Scored by AI", manual: "Scored by a reviewer" } as const;
const EVENT_LABEL: Record<string, string> = {
  tab_hidden: "Left the tab",
  tab_visible: "Came back to the tab",
  blur: "Window lost focus",
  focus: "Window focused",
  paste: "Pasted text",
  resume: "Resumed",
};

/** One candidate's work: answers, files, scores per task, and what happened while they worked. */
export async function SubmissionPage({ params }: RoutePageProps<{ org: string; attemptId: string }>) {
  const { org, attemptId } = await params;
  await requirePageModule(org, "assessments");
  const ctx = await requirePagePermission(org, "assessments.submissions.view");
  if (!uuidSchema.safeParse(attemptId).success) notFound();
  const s = await getSubmission(ctx, attemptId);
  if (!s) notFound();
  const canReview = can(ctx, "assessments.submissions.review") && s.status !== "in_progress";
  const status = submissionStatus(s);
  const when = (iso: string) => formatInZone(iso, ctx.org);

  return (
    <>
      <Link href={`/${ctx.org.slug}/submissions`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        Submissions
      </Link>
      <PageHeader
        title={s.candidateName}
        description={`${s.assessmentTitle} · started ${when(s.startedAt)}${s.submittedAt ? ` · ${s.status === "auto_submitted" ? "submitted when time ran out" : "submitted"} ${when(s.submittedAt)}` : ` · ends ${when(s.deadlineAt)}`}`}
        actions={
          <>
            <StatusBadge role={status.role} label={status.label} />
            <span className="font-heading text-lg font-semibold tabular-nums">{formatScore(s.totalScore, s.maxScore)}</span>
            {canReview && <ReviewActions org={ctx.org.slug} attemptId={s.id} reviewStatus={s.reviewStatus} />}
          </>
        }
      />
      {s.snapshot.tasks.map((task, i) => (
        <TaskCard key={task.id} s={s} index={i} org={ctx.org.slug} canReview={canReview} when={when} />
      ))}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Activity</CardTitle>
        </CardHeader>
        <CardContent>
          {s.events.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing recorded: no tab switches or pastes.</p>
          ) : (
            <ol className="grid gap-1 text-sm">
              {s.events.map((e, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-36 shrink-0 tabular-nums text-muted-foreground">{when(e.occurredAt)}</span>
                  <span>
                    {EVENT_LABEL[e.type] ?? e.type}
                    {e.type === "paste" && typeof e.payload.chars === "number" && ` (${e.payload.chars.toLocaleString("en")} characters)`}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function TaskCard({ s, index, org, canReview, when }: { s: Submission; index: number; org: string; canReview: boolean; when: (iso: string) => string }) {
  const task = s.snapshot.tasks[index]!;
  const response = s.responses[task.id];
  const history = s.evaluations[task.id] ?? [];
  const current = effectiveEvaluation(history);
  const scored = new Map(current?.points.map((p) => [p.id, p]));
  const points = scoringPoints(task);
  const aiRunning = s.aiPending.includes(task.id);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <p className="text-xs text-muted-foreground">Task {index + 1}</p>
          <CardTitle className="text-base">{task.title}</CardTitle>
        </div>
        <div className="text-right text-sm">
          <p className="font-heading text-base font-semibold tabular-nums">{current ? `${current.totalMarks} / ${task.maxMarks}` : `– / ${task.maxMarks}`}</p>
          <p className="text-xs text-muted-foreground">{aiRunning ? "AI scoring…" : current ? `${SOURCE[current.source]}, ${when(current.createdAt)}` : "Not scored yet"}</p>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        {task.type === "long" ? (
          <div className="grid gap-3">
            {task.writtenEnabled && (
              <div className="rounded-lg bg-muted p-4 text-sm whitespace-pre-wrap">{response?.text?.trim() || <span className="text-muted-foreground">No written answer.</span>}</div>
            )}
            {task.uploads.enabled && <ResponseFiles org={org} attemptId={s.id} files={s.files[task.id] ?? []} />}
          </div>
        ) : (
          <ol className="grid gap-3 text-sm">
            {task.questions.map((q, n) => {
              const a = response?.answers[q.id];
              const answer = q.kind === "mcq" ? q.options.find((o) => o.id === a?.option)?.label || (a?.option ? "(a picture)" : "") : a?.text;
              return (
                <li key={q.id} className="grid gap-1">
                  <Markdown images={s.images} className="font-medium">{`${n + 1}. ${q.prompt}`}</Markdown>
                  <p className="rounded-lg bg-muted px-3 py-2">{answer?.trim() || <span className="text-muted-foreground">Not answered.</span>}</p>
                  {q.kind === "short" && q.expectedAnswer.trim() && <p className="text-xs text-muted-foreground">Expected: {q.expectedAnswer}</p>}
                </li>
              );
            })}
          </ol>
        )}

        {current?.injectionSuspected && (
          <p className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
            <ShieldAlert className="size-4 text-destructive" aria-hidden />
            The AI thinks this answer tries to instruct the grader. Check its score yourself.
          </p>
        )}
        {current?.feedback && <p className="text-sm text-muted-foreground">{current.feedback}</p>}

        {canReview ? (
          <ScoreForm
            org={org}
            attemptId={s.id}
            taskId={task.id}
            points={points.map((p) => ({ ...p, required: task.type === "long" && task.rubric.some((r) => r.id === p.id && r.required), current: scored.get(p.id) }))}
            feedback={current?.source === "manual" ? current.feedback : ""}
          />
        ) : (
          <ul className="grid gap-2 text-sm">
            {points.map((p) => {
              const sc = scored.get(p.id);
              return (
                <li key={p.id} className="flex items-start justify-between gap-3">
                  <span>
                    {p.label}
                    {sc?.reasoning && <span className="block text-xs text-muted-foreground">{sc.reasoning}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums">{sc ? `${sc.marks} / ${p.marks}` : formatMarks(p.marks)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
