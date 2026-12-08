"use client";

import { useId, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Trash2 } from "lucide-react";
import { FILE_KINDS } from "@emlynk/files/domain";
import { Button } from "@emlynk/ui/ui/button";
import { Checkbox } from "@emlynk/ui/ui/checkbox";
import { Label } from "@emlynk/ui/ui/label";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { taskMarks, type DraftTask, type UploadSettings } from "../../domain";
import { ConfirmDialog } from "../confirm-dialog";
import { useEditor } from "./context";
import { Labeled, NumberField, TextField, ToggleField } from "./fields";
import { LinksEditor, RubricEditor } from "./lists";
import { MarkdownField } from "./markdown-field";
import { QuestionsEditor } from "./questions";
import { MaterialsEditor } from "./uploads";

const TYPE_LABEL: Record<DraftTask["type"], string> = { long: "Written task", questions: "Questions" };

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-t pt-4">
      <div>
        <h4 className="text-sm font-semibold">{title}</h4>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export function TaskCard(props: {
  task: DraftTask;
  index: number;
  count: number;
  problems: string[];
  open: boolean;
  onToggle: (open: boolean) => void;
  onChange: (task: DraftTask) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { task, onChange } = props;
  const { readOnly } = useEditor();
  const set = (patch: Partial<DraftTask>) => onChange({ ...task, ...patch });
  const marks = taskMarks(task);

  return (
    <details
      id={`task-${task.id}`}
      open={props.open}
      onToggle={(e) => props.onToggle(e.currentTarget.open)}
      className="group rounded-xl border bg-card shadow-xs"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{task.title.trim() || `Task ${props.index + 1}`}</p>
          <p className="text-xs text-muted-foreground">
            {TYPE_LABEL[task.type]} · {marks} {marks === 1 ? "mark" : "marks"}
            {props.problems.length > 0 && <span className="text-amber-700"> · {props.problems.length} to finish</span>}
          </p>
        </div>
        {!readOnly && (
          // Buttons inside <summary> would toggle it; stop that.
          <div className="flex items-center gap-0.5" onClick={(e) => e.preventDefault()}>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Move task up" disabled={props.index === 0} onClick={() => props.onMove(-1)}>
              <ArrowUp />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Move task down" disabled={props.index === props.count - 1} onClick={() => props.onMove(1)}>
              <ArrowDown />
            </Button>
            <ConfirmDialog
              trigger={
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove task">
                  <Trash2 />
                </Button>
              }
              title="Remove this task?"
              description={`“${task.title.trim() || `Task ${props.index + 1}`}” and everything in it will be removed from the draft. Published versions keep it.`}
              confirm="Remove task"
              onConfirm={props.onRemove}
            />
          </div>
        )}
      </summary>

      <div className="grid gap-4 px-4 pb-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <TextField label="Title" value={task.title} maxLength={200} placeholder="e.g. Build a sign-up form" onChange={(title) => set({ title })} />
          <Labeled label="Kind">
            {(id) => (
              <NativeSelect id={id} className="w-44" value={task.type} disabled={readOnly} onChange={(e) => set({ type: e.target.value as DraftTask["type"] })}>
                <option value="long">Written task</option>
                <option value="questions">Questions</option>
              </NativeSelect>
            )}
          </Labeled>
        </div>
        <MarkdownField label="Instructions" value={task.descriptionMd} onChange={(descriptionMd) => set({ descriptionMd })} placeholder="What should the candidate do?" />

        {task.type === "long" ? (
          <>
            <ToggleField
              label="Written answer"
              hint="A text box for their answer. Turn off for upload-only tasks."
              checked={task.writtenEnabled}
              onChange={(writtenEnabled) => set({ writtenEnabled })}
            />
            <Section title="Rubric" description="What you mark against. The task is worth the sum of its points.">
              <RubricEditor rubric={task.rubric} onChange={(rubric) => set({ rubric })} />
            </Section>
          </>
        ) : (
          <Section title="Questions" description="Multiple choice is marked automatically; short answers by AI and reviewers.">
            <QuestionsEditor questions={task.questions} onChange={(questions) => set({ questions })} />
          </Section>
        )}

        <Section title="File uploads" description="Let candidates hand in files (code, designs, documents).">
          <UploadSettingsEditor uploads={task.uploads} onChange={(uploads) => set({ uploads })} />
        </Section>
        <Section title="Links" description="Pages candidates may need, such as a spec or a design file.">
          <LinksEditor links={task.links} onChange={(links) => set({ links })} />
        </Section>
        <Section title="Materials" description="Files candidates download, such as a starter project or a dataset.">
          <MaterialsEditor materials={task.materials} onChange={(materials) => set({ materials })} />
        </Section>

        {props.problems.length > 0 && (
          <ul className="grid gap-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {props.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

function UploadSettingsEditor({ uploads, onChange }: { uploads: UploadSettings; onChange: (u: UploadSettings) => void }) {
  const { readOnly } = useEditor();
  const uid = useId();
  const set = (patch: Partial<UploadSettings>) => onChange({ ...uploads, ...patch });
  return (
    <div className="grid gap-4">
      <ToggleField label="Accept files" checked={uploads.enabled} onChange={(enabled) => set({ enabled, required: enabled && uploads.required })} />
      {uploads.enabled && (
        <>
          <ToggleField label="Required" hint="They can't submit without at least one file." checked={uploads.required} onChange={(required) => set({ required })} />
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">File types</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {FILE_KINDS.map((kind) => (
                <div key={kind.id} className="flex items-center gap-2">
                  <Checkbox
                    id={`${uid}-${kind.id}`}
                    checked={uploads.kinds.includes(kind.id)}
                    disabled={readOnly}
                    onCheckedChange={(v) => set({ kinds: v === true ? [...uploads.kinds, kind.id] : uploads.kinds.filter((k) => k !== kind.id) })}
                  />
                  <Label htmlFor={`${uid}-${kind.id}`}>{kind.label}</Label>
                </div>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-6">
            <NumberField label="Largest file (MB)" value={uploads.maxFileMb} min={1} max={50} onChange={(maxFileMb) => set({ maxFileMb })} />
            <NumberField label="Most files" value={uploads.maxFiles} min={1} max={10} onChange={(maxFiles) => set({ maxFiles })} />
          </div>
        </>
      )}
    </div>
  );
}
