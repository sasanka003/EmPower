"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, UserPlus } from "lucide-react";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@emlynk/ui/ui/dialog";
import { Input } from "@emlynk/ui/ui/input";
import { createCandidateAction, updateCandidateAction } from "./actions";

type Existing = { id: string; firstName: string; lastName: string; email: string; phone: string | null; emailLocked: boolean };

/** Add a candidate (no `candidate`), or edit one. */
export function CandidateDialog({ org, candidate }: { org: string; candidate?: Existing }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const create = useActionForm(createCandidateAction, org, {
    success: "Candidate added",
    onSuccess: (d) => {
      setOpen(false);
      router.push(`/${org}/talent/${d.id}`);
    },
  });
  const update = useActionForm(updateCandidateAction, org, { success: "Saved", onSuccess: () => setOpen(false) });
  const form = candidate ? update : create;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {candidate ? (
          <Button variant="outline">
            <Pencil />
            Edit
          </Button>
        ) : (
          <Button>
            <UserPlus />
            Add candidate
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <form action={form.submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{candidate ? "Edit candidate" : "Add a candidate"}</DialogTitle>
            <DialogDescription>
              {candidate ? "Changes show everywhere this candidate appears." : "Adding someone doesn't email them. Invite them to the portal when you're ready."}
            </DialogDescription>
          </DialogHeader>
          {candidate && <input type="hidden" name="candidateId" value={candidate.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" name="firstName" errors={form.fieldErrors}>
              <Input id="firstName" name="firstName" required maxLength={100} defaultValue={candidate?.firstName} autoComplete="off" />
            </Field>
            <Field label="Last name" name="lastName" errors={form.fieldErrors}>
              <Input id="lastName" name="lastName" maxLength={100} defaultValue={candidate?.lastName} autoComplete="off" />
            </Field>
          </div>
          <Field
            label="Email"
            name="email"
            errors={form.fieldErrors}
            hint={candidate?.emailLocked ? "Linked to their portal account, so it can't change here." : undefined}
          >
            <Input
              id="email"
              name="email"
              type="email"
              required
              defaultValue={candidate?.email}
              readOnly={candidate?.emailLocked}
              autoComplete="off"
            />
          </Field>
          <Field label="Phone (optional)" name="phone" errors={form.fieldErrors} hint="International format, e.g. +94 77 123 4567.">
            <Input id="phone" name="phone" type="tel" defaultValue={candidate?.phone ?? ""} autoComplete="off" />
          </Field>
          <DialogFooter>
            <SubmitButton pending={form.pending} pendingLabel={candidate ? "Saving…" : "Adding…"}>
              {candidate ? "Save" : "Add candidate"}
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
