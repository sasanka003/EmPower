"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@emlynk/ui/ui/dialog";
import { Input } from "@emlynk/ui/ui/input";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { Textarea } from "@emlynk/ui/ui/textarea";
import { createJobAction } from "./actions";

export function NewJobDialog({ org, workflows }: { org: string; workflows: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const form = useActionForm(createJobAction, org, { success: "Job created", onSuccess: (d) => (setOpen(false), router.push(`/${org}/jobs/${d.id}`)) });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus />
          New job
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={form.submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New job</DialogTitle>
            <DialogDescription>The job gets its own copy of the workflow’s steps, which you can change later.</DialogDescription>
          </DialogHeader>
          <Field label="Title" name="title" errors={form.fieldErrors}>
            <Input id="title" name="title" required maxLength={200} autoComplete="off" />
          </Field>
          <Field label="Workflow" name="workflowId" errors={form.fieldErrors} hint={workflows.length ? undefined : "No workflows yet: the job starts with no steps."}>
            <NativeSelect id="workflowId" name="workflowId" defaultValue={workflows[0]?.id ?? ""}>
              <option value="">No workflow</option>
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Status" name="status" errors={form.fieldErrors}>
            <NativeSelect id="status" name="status" defaultValue="open">
              <option value="open">Open</option>
              <option value="draft">Draft</option>
            </NativeSelect>
          </Field>
          <Field label="Description" name="description" errors={form.fieldErrors}>
            <Textarea id="description" name="description" rows={3} maxLength={10_000} />
          </Field>
          <DialogFooter>
            <SubmitButton pending={form.pending} pendingLabel="Creating…">
              Create job
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
