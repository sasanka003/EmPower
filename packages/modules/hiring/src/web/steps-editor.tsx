"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { FieldError } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Card, CardContent } from "@emlynk/ui/ui/card";
import { Input } from "@emlynk/ui/ui/input";
import { Label } from "@emlynk/ui/ui/label";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { Textarea } from "@emlynk/ui/ui/textarea";
import type { FieldErrors } from "@emlynk/core";
import { MAX_STEPS, STEP_KIND_LABELS, STEP_KINDS, type Criterion, type StepKind } from "../domain";
import type { StepOptions } from "./step-options";

export type EditableStep = {
  key: string;
  id?: string;
  name: string;
  kind: StepKind;
  emailTemplateId: string | null;
  assessmentId: string | null;
  guideMd: string;
  criteria: Criterion[];
};

export function toEditable(steps: readonly Omit<EditableStep, "key">[]): EditableStep[] {
  return steps.map((s) => ({ ...s, key: s.id ?? crypto.randomUUID() }));
}

const blank = (): EditableStep => ({ key: crypto.randomUUID(), name: "", kind: "screening", emailTemplateId: null, assessmentId: null, guideMd: "", criteria: [] });

/**
 * Edits a list of steps in order. The whole list goes to the server as JSON
 * in a hidden "steps" field; the first problem comes back under "steps".
 */
export function StepsEditor({ initial, options, errors }: { initial: EditableStep[]; options: StepOptions; errors: FieldErrors }) {
  const [steps, setSteps] = useState<EditableStep[]>(initial.length ? initial : [blank()]);
  const update = (i: number, patch: Partial<EditableStep>) => setSteps((all) => all.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  const move = (i: number, by: number) =>
    setSteps((all) => {
      const next = [...all];
      const [s] = next.splice(i, 1);
      next.splice(i + by, 0, s!);
      return next;
    });
  const payload = steps.map(({ key: _key, ...s }) => s);

  return (
    <div className="grid gap-4">
      <input type="hidden" name="steps" value={JSON.stringify(payload)} />
      <FieldError errors={errors} name="steps" />
      {steps.map((s, i) => (
        <Card key={s.key} className="py-4">
          <CardContent className="grid gap-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-heading text-sm font-semibold">Step {i + 1}</p>
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="icon" aria-label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Move step ${i + 1} down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove step ${i + 1}`} disabled={steps.length === 1} onClick={() => setSteps((all) => all.filter((_, n) => n !== i))}>
                  <Trash2 />
                </Button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={`step-${s.key}-name`}>Name</Label>
                <Input id={`step-${s.key}-name`} value={s.name} maxLength={160} required onChange={(e) => update(i, { name: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`step-${s.key}-kind`}>Kind</Label>
                <NativeSelect id={`step-${s.key}-kind`} value={s.kind} onChange={(e) => update(i, { kind: e.target.value as StepKind })}>
                  {STEP_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {STEP_KIND_LABELS[k]}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`step-${s.key}-email`}>Email on entry</Label>
                <NativeSelect id={`step-${s.key}-email`} value={s.emailTemplateId ?? ""} onChange={(e) => update(i, { emailTemplateId: e.target.value || null })}>
                  <option value="">No email</option>
                  {options.emailTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              {s.kind === "assessment" && (
                <div className="grid gap-1.5">
                  <Label htmlFor={`step-${s.key}-assessment`}>Assessment</Label>
                  <NativeSelect id={`step-${s.key}-assessment`} required value={s.assessmentId ?? ""} onChange={(e) => update(i, { assessmentId: e.target.value || null })}>
                    <option value="">Choose an assessment</option>
                    {options.assessments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`step-${s.key}-guide`}>Guide for the panel</Label>
              <Textarea id={`step-${s.key}-guide`} value={s.guideMd} rows={3} maxLength={20_000} placeholder="What to ask or check. Markdown works." onChange={(e) => update(i, { guideMd: e.target.value })} />
            </div>
            <CriteriaEditor criteria={s.criteria} onChange={(criteria) => update(i, { criteria })} />
          </CardContent>
        </Card>
      ))}
      <Button type="button" variant="outline" className="w-fit" disabled={steps.length >= MAX_STEPS} onClick={() => setSteps((all) => [...all, blank()])}>
        <Plus />
        Add a step
      </Button>
    </div>
  );
}

function CriteriaEditor({ criteria, onChange }: { criteria: Criterion[]; onChange: (c: Criterion[]) => void }) {
  const set = (i: number, patch: Partial<Criterion>) => onChange(criteria.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">Marking criteria</legend>
      {criteria.length === 0 && <p className="text-xs text-muted-foreground">None yet. Evaluators mark against these.</p>}
      {criteria.map((c, i) => (
        <div key={c.id} className="flex items-center gap-2">
          <Input aria-label={`Criterion ${i + 1}`} value={c.description} maxLength={2000} placeholder="What to look for" onChange={(e) => set(i, { description: e.target.value })} />
          <Input aria-label={`Marks for criterion ${i + 1}`} type="number" min={1} max={1000} className="w-24" value={c.marks} onChange={(e) => set(i, { marks: Number(e.target.value) })} />
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove criterion ${i + 1}`} onClick={() => onChange(criteria.filter((_, n) => n !== i))}>
            <X />
          </Button>
        </div>
      ))}
      <Button type="button" variant="ghost" size="sm" className="w-fit" disabled={criteria.length >= 30} onClick={() => onChange([...criteria, { id: crypto.randomUUID(), description: "", marks: 10 }])}>
        <Plus />
        Add a criterion
      </Button>
    </fieldset>
  );
}
