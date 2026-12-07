"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@emlynk/ui/ui/dialog";
import { Input } from "@emlynk/ui/ui/input";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { inviteMemberAction } from "./actions";

export function InviteMemberDialog({ org, roles }: { org: string; roles: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const form = useActionForm(inviteMemberAction, org, {
    success: (d) => (d.existing ? "Added. They can switch to this organization when they next sign in." : "Invitation sent"),
    onSuccess: () => setOpen(false),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus />
          Invite someone
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={form.submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Invite someone</DialogTitle>
            <DialogDescription>They get an email with a link to set their password. You can change their role later.</DialogDescription>
          </DialogHeader>
          <Field label="Name" name="fullName" errors={form.fieldErrors}>
            <Input id="fullName" name="fullName" required maxLength={120} autoComplete="off" />
          </Field>
          <Field label="Email" name="email" errors={form.fieldErrors}>
            <Input id="email" name="email" type="email" required autoComplete="off" />
          </Field>
          <Field label="Role" name="roleId" errors={form.fieldErrors} hint="You can only give roles whose permissions you have yourself.">
            <NativeSelect id="roleId" name="roleId" required defaultValue="">
              <option value="" disabled>
                Choose a role
              </option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </NativeSelect>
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
