"use client";

import { useId, useState, useTransition } from "react";
import { SubmitButton, toast } from "@emlynk/ui/forms";
import { Input } from "@emlynk/ui/ui/input";
import { Label } from "@emlynk/ui/ui/label";
import { Textarea } from "@emlynk/ui/ui/textarea";
import type { PointScore } from "../domain";
import { scoreTaskAction } from "./actions";

type Point = { id: string; label: string; marks: number; required: boolean; current?: PointScore };

/**
 * A reviewer's marks for one task, prefilled with the score that counts now
 * (AI or automatic). Saving adds the reviewer's score; earlier ones are kept.
 */
export function ScoreForm(props: { org: string; attemptId: string; taskId: string; points: Point[]; feedback: string }) {
  const base = useId();
  const [pending, start] = useTransition();
  const [marks, setMarks] = useState(() => Object.fromEntries(props.points.map((p) => [p.id, String(p.current?.marks ?? "")])));
  const [notes, setNotes] = useState(() => Object.fromEntries(props.points.map((p) => [p.id, p.current?.reasoning ?? ""])));
  const [feedback, setFeedback] = useState(props.feedback);
  const total = Math.round(props.points.reduce((sum, p) => sum + Math.min(p.marks, Math.max(0, Number(marks[p.id]) || 0)), 0) * 100) / 100;
  const max = Math.round(props.points.reduce((sum, p) => sum + p.marks, 0) * 100) / 100;

  function save(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const result = await scoreTaskAction(props.org, {
        attemptId: props.attemptId,
        taskId: props.taskId,
        points: props.points.map((p) => ({ id: p.id, marks: Number(marks[p.id]) || 0, reasoning: notes[p.id] ?? "" })),
        feedback,
      });
      if (result.ok) toast.success(`Score saved: ${result.data.total} / ${max}`);
      else toast.error(result.error);
    });
  }

  return (
    <form onSubmit={save} className="grid gap-4 border-t pt-4">
      <ul className="grid gap-4">
        {props.points.map((p) => (
          <li key={p.id} className="grid gap-2 sm:grid-cols-[1fr_7rem] sm:items-start">
            <div className="grid gap-1">
              <Label htmlFor={`${base}-${p.id}`} className="font-normal">
                {p.label}
                {p.required && <span className="ml-2 text-xs font-medium text-muted-foreground">Must-have</span>}
              </Label>
              {p.current?.evidence && <p className="text-xs text-muted-foreground">Evidence: &ldquo;{p.current.evidence}&rdquo;</p>}
              <Input
                aria-label={`Note on: ${p.label}`}
                value={notes[p.id] ?? ""}
                onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))}
                placeholder="Why (optional)"
                maxLength={2000}
              />
            </div>
            <div className="flex items-center gap-2">
              <Input
                id={`${base}-${p.id}`}
                type="number"
                inputMode="decimal"
                min={0}
                max={p.marks}
                step={0.25}
                value={marks[p.id] ?? ""}
                onChange={(e) => setMarks((m) => ({ ...m, [p.id]: e.target.value }))}
                className="w-20 tabular-nums"
              />
              <span className="text-sm text-muted-foreground">/ {p.marks}</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="grid gap-1.5">
        <Label htmlFor={`${base}-feedback`}>Feedback for the team (optional)</Label>
        <Textarea id={`${base}-feedback`} value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={4000} rows={2} />
      </div>
      <div className="flex items-center justify-end gap-3">
        <span className="text-sm tabular-nums text-muted-foreground">
          {total} / {max}
        </span>
        <SubmitButton pending={pending} pendingLabel="Saving…">
          Save score
        </SubmitButton>
      </div>
    </form>
  );
}
