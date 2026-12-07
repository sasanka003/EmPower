"use client";

import { useRouter } from "next/navigation";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Card, CardContent, CardFooter } from "@emlynk/ui/ui/card";
import { Input } from "@emlynk/ui/ui/input";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { createOrgAction } from "@/app/actions";

export function CreateOrgForm({ zones }: { zones: string[] }) {
  const router = useRouter();
  const form = useActionForm(createOrgAction, "", {
    success: "Organization created",
    onSuccess: (id) => router.push(`/orgs/${id}`),
  });

  return (
    <form action={form.submit}>
      <Card>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Name" name="name" errors={form.fieldErrors}>
            <Input id="name" name="name" required maxLength={120} placeholder="Acme Corporation" />
          </Field>
          <Field label="Address" name="slug" errors={form.fieldErrors} hint="Their staff sign in at /<address>. Lowercase letters, numbers and hyphens.">
            <Input id="slug" name="slug" required maxLength={40} placeholder="acme" />
          </Field>
          <Field label="Country" name="country" errors={form.fieldErrors} hint="Two-letter code, e.g. LK or GB.">
            <Input id="country" name="country" required maxLength={2} className="uppercase" />
          </Field>
          <Field label="Time zone" name="timeZone" errors={form.fieldErrors}>
            <NativeSelect id="timeZone" name="timeZone" defaultValue="Asia/Colombo">
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </CardContent>
        <CardFooter className="justify-end">
          <SubmitButton pending={form.pending} pendingLabel="Creating…">
            Create organization
          </SubmitButton>
        </CardFooter>
      </Card>
    </form>
  );
}
