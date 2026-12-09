"use client";

import { useState } from "react";
import { Settings2 } from "lucide-react";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@emlynk/ui/ui/dialog";
import { Input } from "@emlynk/ui/ui/input";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { Textarea } from "@emlynk/ui/ui/textarea";
import type { JobStatus } from "../domain";
import { updateJobAction } from "./actions";

export function JobSettingsDialog({ org, job }: { org: string; job: { id: string; title: string; description: string; status: JobStatus } }) {
  const [open, setOpen] = useState(false);
  const form = useActionForm(updateJobAction, org, { success: "Job saved", onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Settings2 />
          Job details
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={form.submit} className="grid gap-4">
          <input type="hidden" name="jobId" value={job.id} />
          <DialogHeader>
            <DialogTitle>Job details</DialogTitle>
          </DialogHeader>
          <Field label="Title" name="title" errors={form.fieldErrors}>
            <Input id="title" name="title" defaultValue={job.title} required maxLength={200} />
          </Field>
          <Field label="Status" name="status" errors={form.fieldErrors} hint="A closed job takes no new candidates.">
            <NativeSelect id="status" name="status" defaultValue={job.status}>
              <option value="draft">Draft</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </NativeSelect>
          </Field>
          <Field label="Description" name="description" errors={form.fieldErrors}>
            <Textarea id="description" name="description" defaultValue={job.description} rows={4} maxLength={10_000} />
          </Field>
          <DialogFooter>
            <SubmitButton pending={form.pending} pendingLabel="Saving…">
              Save
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
