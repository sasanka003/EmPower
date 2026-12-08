"use client";

import { useState } from "react";
import { UserPlus, X } from "lucide-react";
import { Field, SubmitButton, useAction, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@emlynk/ui/ui/dialog";
import { Input } from "@emlynk/ui/ui/input";
import { inviteAction, withdrawInviteAction } from "./actions";
import { ConfirmDialog } from "./confirm-dialog";

export function InviteDialog({ org, assessmentId }: { org: string; assessmentId: string }) {
  const [open, setOpen] = useState(false);
  const form = useActionForm(inviteAction, org, {
    success: (d) => (d.again ? "Invitation sent again" : "Invitation sent"),
    onSuccess: () => setOpen(false),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus />
          Invite a candidate
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={form.submit} className="grid gap-4">
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <DialogHeader>
            <DialogTitle>Invite a candidate</DialogTitle>
            <DialogDescription>We email them a link to your candidate portal. New people are added to Candidates.</DialogDescription>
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
            <SubmitButton pending={form.pending} pendingLabel="Sending…">
              Send invitation
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function WithdrawButton({ org, assessmentId, candidateId, name }: { org: string; assessmentId: string; candidateId: string; name: string }) {
  const withdraw = useAction(withdrawInviteAction, org);
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon" aria-label={`Withdraw ${name}'s invitation`} disabled={withdraw.pending}>
          <X />
        </Button>
      }
      title="Withdraw the invitation?"
      description={`${name} won't be able to start this assessment. Their candidate record stays.`}
      confirm="Withdraw"
      pending={withdraw.pending}
      onConfirm={() => withdraw.run({ assessmentId, candidateId }, { success: "Invitation withdrawn" })}
    />
  );
}
