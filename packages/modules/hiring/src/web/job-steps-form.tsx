"use client";

import { SubmitButton, useActionForm } from "@emlynk/ui/forms";
import type { StepView } from "../server/steps";
import { saveJobStepsAction } from "./actions";
import type { StepOptions } from "./step-options";
import { StepsEditor, toEditable } from "./steps-editor";

export function JobStepsForm({ org, jobId, steps, options }: { org: string; jobId: string; steps: StepView[]; options: StepOptions }) {
  const form = useActionForm(saveJobStepsAction, org, { success: "Steps saved" });
  return (
    <form action={form.submit} className="grid gap-6">
      <input type="hidden" name="jobId" value={jobId} />
      <StepsEditor initial={toEditable(steps)} options={options} errors={form.fieldErrors} />
      <SubmitButton pending={form.pending} pendingLabel="Saving…" className="w-fit justify-self-end">
        Save steps
      </SubmitButton>
    </form>
  );
}
