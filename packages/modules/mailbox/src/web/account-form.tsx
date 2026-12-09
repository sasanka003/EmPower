"use client";

import { Field, SubmitButton, useAction, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Input } from "@emlynk/ui/ui/input";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { addAccountAction, toggleAccountAction } from "./actions";

export function AccountForm({ org }: { org: string }) {
  const form = useActionForm(addAccountAction, org, { success: "Mailbox connected. The first check runs within a minute." });
  return (
    <form action={form.submit} className="grid gap-3">
      <Field label="Address" name="address" errors={form.fieldErrors}>
        <Input id="address" name="address" type="email" required maxLength={254} placeholder="careers@example.com" />
      </Field>
      <Field label="Provider" name="provider" errors={form.fieldErrors}>
        <NativeSelect id="provider" name="provider" defaultValue="zoho">
          <option value="zoho">Zoho Mail</option>
          <option value="mailpit">Mailpit (local testing)</option>
        </NativeSelect>
      </Field>
      <Field label="Replies a minute" name="sendPerMinute" errors={form.fieldErrors} hint="Kept low so the provider doesn't throttle the account.">
        <Input id="sendPerMinute" name="sendPerMinute" type="number" min={1} max={120} defaultValue={20} />
      </Field>
      <SubmitButton pending={form.pending} pendingLabel="Connecting…" className="w-fit">
        Connect mailbox
      </SubmitButton>
    </form>
  );
}

export function AccountToggle({ org, accountId, enabled }: { org: string; accountId: string; enabled: boolean }) {
  const toggle = useAction(toggleAccountAction, org);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={toggle.pending}
      onClick={() => toggle.run({ accountId, enabled: !enabled }, { success: enabled ? "Mailbox paused" : "Mailbox turned on" })}
    >
      {enabled ? "Pause" : "Turn on"}
    </Button>
  );
}
