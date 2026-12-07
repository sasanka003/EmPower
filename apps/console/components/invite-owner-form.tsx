"use client";

import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Input } from "@emlynk/ui/ui/input";
import { inviteOwnerAction } from "@/app/actions";

export function InviteOwnerForm({ orgId }: { orgId: string }) {
  const form = useActionForm(inviteOwnerAction, orgId, {
    success: (r) => (r.existing ? "They already have an account: they're the Owner now" : "Invitation sent"),
  });
  return (
    <form action={form.submit} className="grid gap-4 rounded-lg border p-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
      <Field label="Owner's name" name="fullName" errors={form.fieldErrors}>
        <Input id="fullName" name="fullName" required maxLength={120} />
      </Field>
      <Field label="Owner's email" name="email" errors={form.fieldErrors}>
        <Input id="email" name="email" type="email" required />
      </Field>
      <SubmitButton pending={form.pending} pendingLabel="Inviting…">
        Invite Owner
      </SubmitButton>
    </form>
  );
}
