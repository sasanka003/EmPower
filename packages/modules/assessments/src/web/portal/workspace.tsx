"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Download, ExternalLink } from "lucide-react";
import { formatBytes } from "@emlynk/files/domain";
import { toast } from "@emlynk/ui/forms";
import { brandButton, brandButtonOutline, brandPanel } from "@emlynk/ui/shell/brand-classes";
import { Markdown } from "@emlynk/ui/shell/markdown";
import { cn } from "@emlynk/ui/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@emlynk/ui/ui/dialog";
import { formatMarks, incompleteReason, unansweredCount, type CandidateView, type QuestionAnswers } from "../../domain";
import { materialAction, submitAction } from "./actions";
import { QuestionsAnswer, SaveIndicator, UploadAnswer, WrittenAnswer, type UploadedFile } from "./answers";
import { Timer } from "./timer";
import { useAutosave, useProctoring } from "./use-taking";

export type WorkspaceProps = {
  slug: string;
  assessmentId: string;
  attemptId: string;
  view: CandidateView;
  images: Record<string, string>;
  deadlineAt: string;
  serverNow: string;
  texts: Record<string, string>;
  answers: Record<string, QuestionAnswers>;
  files: Record<string, UploadedFile[]>;
};

/** The candidate's working view: one task at a time, autosaved, with a timer and Submit. */
export function Workspace(props: WorkspaceProps) {
  const { slug, attemptId, view } = props;
  const router = useRouter();
  const [active, setActive] = useState(0);
  const [texts, setTexts] = useState(props.texts);
  const [answers, setAnswers] = useState(props.answers);
  const [files, setFiles] = useState(props.files);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const leave = useCallback(
    (message?: string) => {
      if (message) toast.info(message);
      router.replace(`/assessments/${props.assessmentId}`);
    },
    [router, props.assessmentId],
  );
  const autosave = useAutosave(slug, attemptId, leave);
  const record = useProctoring(slug, attemptId);

  const submit = useCallback(
    async (auto: boolean) => {
      if (submitting) return;
      setSubmitting(true);
      const saved = await autosave.flushAll();
      if (!saved && !auto) {
        setSubmitting(false);
        toast.error("Some answers aren't saved yet. Check your connection, then submit again.");
        return;
      }
      autosave.stop();
      const result = await submitAction(slug, { attemptId });
      if (!result.ok && !result.closed) {
        setSubmitting(false);
        toast.error(result.error);
        return;
      }
      leave(auto ? "Time is up. Your saved work was submitted." : undefined);
    },
    [submitting, autosave, slug, attemptId, leave],
  );

  const task = view.tasks[active]!;
  const stateOf = (t: (typeof view.tasks)[number]) => ({ text: texts[t.id], answers: answers[t.id], files: files[t.id]?.length ?? 0 });
  const incomplete = view.tasks.flatMap((t) => {
    const reason = incompleteReason(t, stateOf(t));
    return reason ? [{ title: t.title, reason }] : [];
  });

  function go(index: number) {
    void autosave.save(task.id);
    setActive(index);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function download(fileId: string) {
    const result = await materialAction(slug, { attemptId, fileId });
    if (result.ok) window.location.assign(result.data.url);
    else toast.error(result.error);
  }

  return (
    <div className="grid gap-6">
      <div className="sticky top-0 z-10 -mx-4 grid gap-3 border-b border-brand-border bg-brand-bg/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 truncate font-semibold text-white">{view.title}</p>
          <Timer
            deadlineAt={props.deadlineAt}
            serverNow={props.serverNow}
            onWarning={(m) => toast.warning(m === 1 ? "1 minute left. Your saved work is submitted when time runs out." : `${m} minutes left.`)}
            onExpire={() => void submit(true)}
          />
          <button type="button" className={brandButton} disabled={submitting} onClick={() => setConfirming(true)}>
            {submitting ? "Submitting…" : "Submit"}
          </button>
        </div>
        <nav aria-label="Tasks" className="flex gap-1 overflow-x-auto">
          {view.tasks.map((t, i) => {
            const done = !incompleteReason(t, stateOf(t));
            return (
              <button
                key={t.id}
                type="button"
                aria-current={i === active ? "step" : undefined}
                onClick={() => go(i)}
                className={cn(
                  "flex shrink-0 items-center gap-2 border-b-2 px-2 py-1.5 text-sm",
                  i === active ? "border-brand-accent text-white" : "border-transparent text-brand-muted hover:text-brand-text",
                )}
              >
                <span className={cn("flex size-5 items-center justify-center rounded-full text-[11px] font-semibold", done ? "bg-white/15 text-white" : "bg-brand-surface")}>
                  {done ? <Check className="size-3" aria-label="Answered" /> : i + 1}
                </span>
                <span className="max-w-40 truncate">{t.title}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <section className={`${brandPanel} grid gap-4`}>
        <div className="flex items-start justify-between gap-3">
          <div className="grid gap-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-accent">
              Task {active + 1} of {view.tasks.length}
            </p>
            <h1 className="font-heading text-xl font-semibold text-white">{task.title}</h1>
          </div>
          <span className="shrink-0 text-xs text-brand-muted">{formatMarks(task.maxMarks)}</span>
        </div>
        {task.descriptionMd.trim() && <Markdown images={props.images}>{task.descriptionMd}</Markdown>}
        {task.links.length > 0 && (
          <ul className="grid gap-2">
            {task.links.map((l) => (
              <li key={l.id}>
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm underline underline-offset-4">
                  <ExternalLink className="size-4 text-brand-accent" aria-hidden />
                  {l.label}
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        {task.materials.length > 0 && (
          <ul className="grid gap-2">
            {task.materials.map((m) => (
              <li key={m.fileId}>
                <button type="button" onClick={() => void download(m.fileId)} className="flex w-full items-center gap-3 rounded-lg border border-brand-border px-3 py-2 text-left text-sm hover:bg-white/5">
                  <Download className="size-4 shrink-0 text-brand-accent" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{m.fileName}</span>
                  <span className="shrink-0 text-xs text-brand-muted">{formatBytes(m.sizeBytes)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${brandPanel} grid gap-5`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">
            Your answer
            {task.type === "questions" && (
              <span className="font-normal text-brand-muted">
                {" "}
                ({task.questions.length - unansweredCount(task, answers[task.id])} of {task.questions.length} answered)
              </span>
            )}
          </h2>
          <SaveIndicator state={autosave.state[task.id]} />
        </div>
        {task.type === "questions" ? (
          <QuestionsAnswer
            task={task}
            answers={answers[task.id] ?? {}}
            images={props.images}
            disabled={submitting}
            onPaste={(chars) => record("paste", { taskId: task.id, chars })}
            onChange={(questionId, value) => {
              const next = { ...(answers[task.id] ?? {}), [questionId]: value };
              setAnswers((a) => ({ ...a, [task.id]: next }));
              autosave.queue(task.id, { answers: next }, value.option ? 300 : undefined);
            }}
          />
        ) : (
          task.writtenEnabled && (
            <WrittenAnswer
              label="Written answer"
              value={texts[task.id] ?? ""}
              disabled={submitting}
              onBlur={() => void autosave.save(task.id)}
              onPaste={(chars) => record("paste", { taskId: task.id, chars })}
              onChange={(text) => {
                setTexts((t) => ({ ...t, [task.id]: text }));
                autosave.queue(task.id, { text });
              }}
            />
          )
        )}
        {task.type === "long" && task.uploads.enabled && (
          <UploadAnswer
            slug={slug}
            attemptId={attemptId}
            task={task}
            files={files[task.id] ?? []}
            disabled={submitting}
            onClosed={leave}
            onChange={(next) => setFiles((f) => ({ ...f, [task.id]: next }))}
          />
        )}
      </section>

      <div className="flex justify-between gap-3">
        <button type="button" className={cn(brandButtonOutline, active === 0 && "invisible")} onClick={() => go(active - 1)}>
          <ArrowLeft className="size-4" aria-hidden /> Previous
        </button>
        {active < view.tasks.length - 1 ? (
          <button type="button" className={brandButtonOutline} onClick={() => go(active + 1)}>
            Next task <ArrowRight className="size-4" aria-hidden />
          </button>
        ) : (
          <button type="button" className={brandButton} onClick={() => setConfirming(true)}>
            Review and submit
          </button>
        )}
      </div>

      <Dialog open={confirming} onOpenChange={(open) => !submitting && setConfirming(open)}>
        <DialogContent className="dark border-brand-border bg-brand-surface text-brand-text">
          <DialogHeader>
            <DialogTitle className="text-white">Submit your assessment?</DialogTitle>
            <DialogDescription className="text-brand-muted">You can&rsquo;t change your answers after submitting.</DialogDescription>
          </DialogHeader>
          {incomplete.length > 0 ? (
            <div className="grid gap-2 rounded-lg border border-brand-border p-3 text-sm">
              <p className="flex items-center gap-2 font-medium text-white">
                <AlertTriangle className="size-4 text-brand-accent" aria-hidden /> Some tasks look unfinished:
              </p>
              <ul className="grid list-disc gap-1 pl-6 text-brand-muted">
                {incomplete.map((t) => (
                  <li key={t.title}>
                    {t.title} ({t.reason})
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-brand-muted">Every task has an answer.</p>
          )}
          <DialogFooter className="gap-2">
            <button type="button" className={brandButtonOutline} disabled={submitting} onClick={() => setConfirming(false)}>
              Keep working
            </button>
            <button type="button" className={brandButton} disabled={submitting} onClick={() => void submit(false)}>
              {submitting ? "Submitting…" : "Submit now"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
