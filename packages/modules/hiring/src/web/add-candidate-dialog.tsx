"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@emlynk/ui/ui/dialog";
import { Input } from "@emlynk/ui/ui/input";
import { addApplicationAction } from "./actions";

export function AddCandidateDialog({ org, jobId, firstStep }: { org: string; jobId: string; firstStep: string | null }) {
  const [open, setOpen] = useState(false);
  const form = useActionForm(addApplicationAction, org, { success: "Candidate added", onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus />
          Add a candidate
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={form.submit} className="grid gap-4">
          <input type="hidden" name="jobId" value={jobId} />
          <DialogHeader>
            <DialogTitle>Add a candidate</DialogTitle>
            <DialogDescription>
              {firstStep ? `They start in "${firstStep}" and get its email, if it has one.` : "The job has no steps yet, so they wait unplaced."} New people are added to Candidates.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" name="firstName" errors={form.fieldErrors}>
              <Input id="firstName" name="firstName" required maxLength={100} autoComplete="off" />
            </Field>
            <Field label="Last name" name="lastName" errors={form.fieldErrors}>
              <Input id="lastName" name="lastName" maxLength={100} autoComplete="off" />
            </Field>
          </div>
          <Field label="Email" name="email" errors={form.fieldErrors}>
            <Input id="email" name="email" type="email" required maxLength={254} autoComplete="off" />
          </Field>
          <DialogFooter>
            <SubmitButton pending={form.pending} pendingLabel="Adding…">
              Add candidate
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
