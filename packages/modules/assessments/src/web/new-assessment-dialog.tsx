"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@emlynk/ui/ui/dialog";
import { Input } from "@emlynk/ui/ui/input";
import { createAssessmentAction } from "./actions";

export function NewAssessmentDialog({ org }: { org: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const form = useActionForm(createAssessmentAction, org, {
    success: "Assessment created",
    onSuccess: (d) => {
      setOpen(false);
      router.push(`/${org}/assessments/${d.id}`);
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus />
          New assessment
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={form.submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New assessment</DialogTitle>
            <DialogDescription>Give it a title. You&rsquo;ll add tasks next, and candidates see nothing until you publish and open it.</DialogDescription>
          </DialogHeader>
          <Field label="Title" name="title" errors={form.fieldErrors}>
            <Input id="title" name="title" required maxLength={200} placeholder="e.g. Frontend engineer take-home" autoComplete="off" />
          </Field>
          <DialogFooter>
            <SubmitButton pending={form.pending} pendingLabel="Creating…">
              Create
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
