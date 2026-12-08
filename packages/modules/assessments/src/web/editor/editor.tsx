"use client";

import { useMemo, useState } from "react";
import { toast } from "@emlynk/ui/forms";
import { AlertTriangle, Check, CloudUpload, Loader2, Plus, RefreshCw } from "lucide-react";
import { Button } from "@emlynk/ui/ui/button";
import { LIMITS, newTask, publishProblems, totalMarks, type Draft, type DraftImage, type DraftTask } from "../../domain";
import { publishAction } from "../actions";
import { EditorContext, type EditorContextValue } from "./context";
import { DetailsCard } from "./details-card";
import { useDraftSaver, type SaveStatus } from "./draft-saver";
import { moved, removed } from "./fields";
import { TaskCard } from "./task-card";

const SAVE_LABEL: Record<SaveStatus, string> = {
  saved: "All changes saved",
  pending: "Unsaved changes",
  saving: "Saving…",
  error: "Couldn't save. Retrying when you next change something.",
  conflict: "Someone else saved this. Reload to continue.",
};

export function AssessmentEditor(props: {
  org: string;
  assessmentId: string;
  draft: Draft;
  revision: number;
  readOnly: boolean;
  imageUrls: Record<string, string>;
  published: boolean;
  hasUnpublishedChanges: boolean;
}) {
  const [draft, setDraft] = useState(props.draft);
  const [imageUrls, setImageUrls] = useState(props.imageUrls);
  const [openTasks, setOpenTasks] = useState<Set<string>>(() => new Set(props.draft.tasks.length === 1 ? [props.draft.tasks[0]!.id] : []));
  const [changed, setChanged] = useState(props.hasUnpublishedChanges || !props.published);
  const [publishing, setPublishing] = useState(false);
  const saver = useDraftSaver({ org: props.org, assessmentId: props.assessmentId, revision: props.revision, draft, enabled: !props.readOnly });

  const update = (fn: (d: Draft) => Draft) => {
    setDraft(fn);
    setChanged(true);
  };
  const setTask = (id: string, task: DraftTask) => update((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? task : t)) }));

  const context = useMemo<EditorContextValue>(
    () => ({
      org: props.org,
      assessmentId: props.assessmentId,
      readOnly: props.readOnly,
      imageUrls,
      addImage: (image: DraftImage, url: string | null) => {
        if (url) setImageUrls((m) => ({ ...m, [image.fileId]: url }));
        setDraft((d) => ({ ...d, images: [...d.images.filter((i) => i.fileId !== image.fileId), image] }));
        setChanged(true);
      },
    }),
    [props.org, props.assessmentId, props.readOnly, imageUrls],
  );

  const problems = useMemo(() => publishProblems(draft), [draft]);
  const general = problems.filter((p) => !p.taskId);

  async function publish() {
    setPublishing(true);
    try {
      if (!(await saver.flush())) return;
      const result = await publishAction(props.org, { assessmentId: props.assessmentId, revision: saver.revision() });
      if (result.ok) {
        setChanged(false);
        toast.success(`Published version ${result.data.version}`);
      } else toast.error(result.error);
    } finally {
      setPublishing(false);
    }
  }

  function addTask(type: DraftTask["type"]) {
    const task = newTask(type);
    update((d) => ({ ...d, tasks: [...d.tasks, task] }));
    setOpenTasks((s) => new Set(s).add(task.id));
    requestAnimationFrame(() => document.getElementById(`task-${task.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <EditorContext value={context}>
      <div className="grid gap-6">
        {!props.readOnly && (
          <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-lg border bg-background/95 px-3 py-2 backdrop-blur">
            <SaveIndicator status={saver.status} />
            <span className="text-sm text-muted-foreground">
              · {draft.tasks.length} {draft.tasks.length === 1 ? "task" : "tasks"} · {totalMarks(draft)} marks
            </span>
            <div className="ml-auto flex items-center gap-2">
              {problems.length > 0 && <span className="text-sm text-amber-700">{problems.length} to finish before publishing</span>}
              {saver.status === "conflict" ? (
                <Button variant="outline" onClick={() => window.location.reload()}>
                  <RefreshCw />
                  Reload
                </Button>
              ) : (
                <Button disabled={publishing || problems.length > 0 || !changed} aria-busy={publishing} onClick={() => void publish()}>
                  {publishing ? <Loader2 className="animate-spin" /> : <CloudUpload />}
                  {publishing ? "Publishing…" : props.published ? "Publish changes" : "Publish"}
                </Button>
              )}
            </div>
          </div>
        )}

        {general.length > 0 && !props.readOnly && (
          <ul className="grid gap-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {general.map((p) => (
              <li key={p.message}>{p.message}</li>
            ))}
          </ul>
        )}

        <DetailsCard draft={draft} onChange={(patch) => update((d) => ({ ...d, ...patch }))} />

        <section className="grid gap-3" aria-labelledby="tasks-heading">
          <h2 id="tasks-heading" className="text-lg font-semibold">
            Tasks
          </h2>
          {draft.tasks.map((task, i) => (
            <TaskCard
              key={task.id}
              task={task}
              index={i}
              count={draft.tasks.length}
              problems={problems.filter((p) => p.taskId === task.id).map((p) => p.message)}
              open={openTasks.has(task.id)}
              onToggle={(open) =>
                setOpenTasks((s) => {
                  const next = new Set(s);
                  if (open) next.add(task.id);
                  else next.delete(task.id);
                  return next;
                })
              }
              onChange={(t) => setTask(task.id, t)}
              onMove={(delta) => update((d) => ({ ...d, tasks: moved(d.tasks, i, delta) }))}
              onRemove={() => update((d) => ({ ...d, tasks: removed(d.tasks, i) }))}
            />
          ))}
          {draft.tasks.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No tasks yet.</p>}
          {!props.readOnly && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={draft.tasks.length >= LIMITS.tasks} onClick={() => addTask("long")}>
                <Plus />
                Written task
              </Button>
              <Button variant="outline" disabled={draft.tasks.length >= LIMITS.tasks} onClick={() => addTask("questions")}>
                <Plus />
                Questions
              </Button>
            </div>
          )}
        </section>
      </div>
    </EditorContext>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  const icon =
    status === "saving" ? (
      <Loader2 className="size-4 animate-spin" aria-hidden />
    ) : status === "error" || status === "conflict" ? (
      <AlertTriangle className="size-4 text-destructive" aria-hidden />
    ) : status === "saved" ? (
      <Check className="size-4 text-green-700" aria-hidden />
    ) : null;
  return (
    <span className="flex items-center gap-1.5 text-sm" role="status" aria-live="polite">
      {icon}
      {SAVE_LABEL[status]}
    </span>
  );
}
