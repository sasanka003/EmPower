"use client";

import { useId, useRef, useState } from "react";
import { Check, CloudOff, Loader2, Paperclip, X } from "lucide-react";
import { acceptAttribute, describeAllowed, formatBytes } from "@emlynk/files/domain";
import { toast } from "@emlynk/ui/forms";
import { brandButtonOutline, brandInput, brandTextarea } from "@emlynk/ui/shell/brand-classes";
import { putFile } from "@emlynk/ui/lib/upload";
import { cn } from "@emlynk/ui/lib/utils";
import { MAX_SHORT_ANSWER, MAX_WRITTEN, formatMarks, type CandidateView, type QuestionAnswers } from "../../domain";
import { confirmUploadAction, removeFileAction, startUploadAction } from "./actions";
import type { SaveState } from "./use-taking";

type Task = CandidateView["tasks"][number];
export type UploadedFile = { fileId: string; fileName: string; sizeBytes: number };

export function SaveIndicator({ state }: { state?: SaveState }) {
  if (!state) return null;
  const view = {
    saved: { icon: <Check className="size-3.5" aria-hidden />, label: "Saved", className: "text-brand-muted" },
    dirty: { icon: null, label: "Not saved yet", className: "text-brand-muted" },
    saving: { icon: <Loader2 className="size-3.5 animate-spin" aria-hidden />, label: "Saving…", className: "text-brand-muted" },
    error: { icon: <CloudOff className="size-3.5" aria-hidden />, label: "Couldn't save. Retrying…", className: "text-brand-accent" },
  }[state];
  return (
    <span className={cn("flex items-center gap-1 text-xs", view.className)} aria-live="polite">
      {view.icon}
      {view.label}
    </span>
  );
}

export function WrittenAnswer(props: { value: string; onChange: (v: string) => void; onBlur: () => void; onPaste: (chars: number) => void; disabled: boolean; label: string }) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-semibold text-white">
        {props.label}
      </label>
      <textarea
        id={id}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value.slice(0, MAX_WRITTEN))}
        onBlur={props.onBlur}
        onPaste={(e) => props.onPaste(e.clipboardData.getData("text").length)}
        disabled={props.disabled}
        rows={14}
        placeholder="Explain your approach, the decisions you made and why…"
        className={cn(brandTextarea, "min-h-72")}
      />
      <p className="text-right text-xs text-brand-muted">
        {props.value.length.toLocaleString("en")} / {MAX_WRITTEN.toLocaleString("en")}
      </p>
    </div>
  );
}

export function QuestionsAnswer(props: {
  task: Task;
  answers: QuestionAnswers;
  images: Record<string, string>;
  onChange: (questionId: string, value: { text?: string; option?: string }) => void;
  onPaste: (chars: number) => void;
  disabled: boolean;
}) {
  const base = useId();
  return (
    <ol className="grid gap-6">
      {props.task.questions.map((q, i) => (
        <li key={q.id} className="grid gap-3">
          <div className="flex items-start justify-between gap-3">
            <p className="font-medium text-white">
              <span className="text-brand-muted">{i + 1}. </span>
              {q.prompt}
            </p>
            <span className="shrink-0 text-xs text-brand-muted">{formatMarks(q.marks)}</span>
          </div>
          {q.images.map((img) =>
            props.images[img.id] ? (
              // Signed storage URLs; see Markdown for why not next/image.
              // eslint-disable-next-line @next/next/no-img-element
              <img key={img.id} src={props.images[img.id]} alt={img.alt} className="max-h-80 max-w-full rounded-lg" />
            ) : null,
          )}
          {q.kind === "mcq" ? (
            <div role="radiogroup" aria-label={`Question ${i + 1}`} className="grid gap-2">
              {q.options.map((o) => {
                const checked = props.answers[q.id]?.option === o.id;
                return (
                  <label
                    key={o.id}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm",
                      checked ? "border-brand-accent bg-brand-accent/10" : "border-brand-border hover:bg-white/5",
                    )}
                  >
                    <input
                      type="radio"
                      name={`${base}-${q.id}`}
                      checked={checked}
                      onChange={() => props.onChange(q.id, { option: o.id })}
                      disabled={props.disabled}
                      className="mt-0.5 accent-brand-accent"
                    />
                    <span className="grid gap-2">
                      {o.label && <span>{o.label}</span>}
                      {o.imageId && props.images[o.imageId] && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={props.images[o.imageId]} alt={o.label || `Option picture`} className="max-h-48 max-w-full rounded-md" />
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <textarea
              aria-label={`Answer to question ${i + 1}`}
              value={props.answers[q.id]?.text ?? ""}
              onChange={(e) => props.onChange(q.id, { text: e.target.value.slice(0, MAX_SHORT_ANSWER) })}
              onPaste={(e) => props.onPaste(e.clipboardData.getData("text").length)}
              disabled={props.disabled}
              rows={3}
              className={brandInput}
            />
          )}
        </li>
      ))}
    </ol>
  );
}

/** Files for a task: upload (straight to storage, then checked), list, remove. */
export function UploadAnswer(props: {
  slug: string;
  attemptId: string;
  task: Task;
  files: UploadedFile[];
  onChange: (files: UploadedFile[]) => void;
  onClosed: (message: string) => void;
  disabled: boolean;
}) {
  const { uploads } = props.task;
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const full = props.files.length >= uploads.maxFiles;

  async function upload(file: File) {
    setProgress(0);
    try {
      const ids = { attemptId: props.attemptId, taskId: props.task.id };
      const start = await startUploadAction(props.slug, { ...ids, fileName: file.name, sizeBytes: file.size });
      if (!start.ok) return start.closed ? props.onClosed(start.error) : toast.error(start.error);
      await putFile(start.data.url, file, setProgress);
      const done = await confirmUploadAction(props.slug, { attemptId: props.attemptId, fileId: start.data.fileId });
      if (!done.ok) return done.closed ? props.onClosed(done.error) : toast.error(done.error);
      props.onChange([...props.files, done.data]);
      toast.success(`${done.data.fileName} uploaded`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The upload failed. Try again.");
    } finally {
      setProgress(null);
    }
  }

  async function remove(fileId: string) {
    const result = await removeFileAction(props.slug, { attemptId: props.attemptId, fileId });
    if (!result.ok) return result.closed ? props.onClosed(result.error) : toast.error(result.error);
    props.onChange(props.files.filter((f) => f.fileId !== fileId));
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <h3 className="text-sm font-semibold text-white">
          Files{uploads.required ? " (required)" : ""}
        </h3>
        <p className="text-xs text-brand-muted">
          {describeAllowed(uploads.kinds)}. Up to {uploads.maxFiles} file{uploads.maxFiles === 1 ? "" : "s"}, {uploads.maxFileMb} MB each.
        </p>
      </div>
      {props.files.length > 0 && (
        <ul className="grid gap-2">
          {props.files.map((f) => (
            <li key={f.fileId} className="flex items-center gap-3 rounded-lg border border-brand-border px-3 py-2 text-sm">
              <Paperclip className="size-4 shrink-0 text-brand-muted" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{f.fileName}</span>
              <span className="shrink-0 text-xs text-brand-muted">{formatBytes(f.sizeBytes)}</span>
              <button type="button" onClick={() => void remove(f.fileId)} disabled={props.disabled} aria-label={`Remove ${f.fileName}`} className="rounded p-1 hover:bg-white/10">
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <div>
          <button type="button" className={brandButtonOutline} disabled={props.disabled || progress !== null} onClick={() => input.current?.click()}>
            {progress !== null ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Paperclip className="size-4" aria-hidden />}
            {progress !== null ? `Uploading… ${Math.round(progress * 100)}%` : "Upload a file"}
          </button>
          <input
            ref={input}
            type="file"
            hidden
            accept={acceptAttribute(uploads.kinds)}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
        </div>
      )}
    </div>
  );
}
