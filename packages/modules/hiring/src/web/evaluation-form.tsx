"use client";

import { useState } from "react";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Input } from "@emlynk/ui/ui/input";
import { Label } from "@emlynk/ui/ui/label";
import { Textarea } from "@emlynk/ui/ui/textarea";
import type { Criterion, EvaluationScore } from "../domain";
import { saveEvaluationAction } from "./actions";

/** The caller's own marks for one step, criterion by criterion. */
export function EvaluationForm(props: { org: string; applicationId: string; stepId: string; criteria: Criterion[]; mine: { scores: EvaluationScore[]; notes: string } | null }) {
  const { criteria } = props;
  const [marks, setMarks] = useState<Record<string, string>>(() => Object.fromEntries((props.mine?.scores ?? []).map((s) => [s.criterionId, String(s.marks)])));
  const form = useActionForm(saveEvaluationAction, props.org, { success: (d) => `Evaluation saved: ${d.total} / ${d.maxTotal}` });
  const scores = criteria.filter((c) => marks[c.id] !== undefined && marks[c.id] !== "").map((c) => ({ criterionId: c.id, marks: Number(marks[c.id]), note: "" }));
  const total = scores.reduce((n, s) => n + (Number.isFinite(s.marks) ? s.marks : 0), 0);
  const max = criteria.reduce((n, c) => n + c.marks, 0);

  return (
    <form action={form.submit} className="grid gap-4">
      <input type="hidden" name="applicationId" value={props.applicationId} />
      <input type="hidden" name="stepId" value={props.stepId} />
      <input type="hidden" name="scores" value={JSON.stringify(scores)} />
      <ul className="grid gap-3">
        {criteria.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-4">
            <Label htmlFor={`mark-${c.id}`} className="font-normal">
              {c.description}
            </Label>
            <div className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground">
              <Input
                id={`mark-${c.id}`}
                type="number"
                min={0}
                max={c.marks}
                step="any"
                className="w-20"
                value={marks[c.id] ?? ""}
                onChange={(e) => setMarks((m) => ({ ...m, [c.id]: e.target.value }))}
              />
              / {c.marks}
            </div>
          </li>
        ))}
      </ul>
      <Field label="Notes" name="notes" errors={form.fieldErrors}>
        <Textarea id="notes" name="notes" rows={3} maxLength={4000} defaultValue={props.mine?.notes} />
      </Field>
      <div className="flex items-center justify-between gap-2">
        <p className="font-heading text-sm font-semibold tabular-nums">
          {total} / {max}
        </p>
        <SubmitButton pending={form.pending} pendingLabel="Saving…">
          Save evaluation
        </SubmitButton>
      </div>
    </form>
  );
}
