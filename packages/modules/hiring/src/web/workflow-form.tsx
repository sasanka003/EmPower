"use client";

import { useRouter } from "next/navigation";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Checkbox } from "@emlynk/ui/ui/checkbox";
import { Input } from "@emlynk/ui/ui/input";
import { Label } from "@emlynk/ui/ui/label";
import { Textarea } from "@emlynk/ui/ui/textarea";
import type { Workflow } from "../server/workflows";
import { createWorkflowAction, updateWorkflowAction } from "./actions";
import type { StepOptions } from "./step-options";
import { StepsEditor, toEditable } from "./steps-editor";

export function WorkflowForm({ org, workflow, options }: { org: string; workflow: Workflow | null; options: StepOptions }) {
  const router = useRouter();
  const created = useActionForm(createWorkflowAction, org, { success: "Workflow saved", onSuccess: (d) => router.replace(`/${org}/workflows/${d.id}`) });
  const updated = useActionForm(updateWorkflowAction, org, { success: "Workflow saved" });
  const form = workflow ? updated : created;
  return (
    <form action={form.submit} className="grid gap-6">
      {workflow && <input type="hidden" name="workflowId" value={workflow.id} />}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Name" name="name" errors={form.fieldErrors} hint="e.g. “Software engineering”.">
          <Input id="name" name="name" defaultValue={workflow?.name} required maxLength={160} />
        </Field>
        <Field label="Description" name="description" errors={form.fieldErrors}>
          <Textarea id="description" name="description" defaultValue={workflow?.description} rows={1} maxLength={2000} />
        </Field>
      </div>
      <StepsEditor initial={toEditable(workflow?.steps ?? [])} options={options} errors={form.fieldErrors} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        {workflow ? (
          <div className="flex items-center gap-2">
            <Checkbox id="archived" name="archived" defaultChecked={workflow.archived} />
            <Label htmlFor="archived">Archived (not offered for new jobs)</Label>
          </div>
        ) : (
          <span />
        )}
        <SubmitButton pending={form.pending} pendingLabel="Saving…">
          Save workflow
        </SubmitButton>
      </div>
    </form>
  );
}
