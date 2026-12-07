"use client";

import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { Input } from "@emlynk/ui/ui/input";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { LOCALES } from "../domain";
import { updateOrgSettingsAction } from "./actions";

type Values = { name: string; timeZone: string; locale: string; accent: string; logoOnDarkUrl: string; emailFooter: string };

export function SettingsForm({ org, initial, zones }: { org: string; initial: Values; zones: string[] }) {
  const form = useActionForm(updateOrgSettingsAction, org, { success: "Settings saved" });

  return (
    <form action={form.submit} className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Organization</CardTitle>
          <CardDescription>Shown to your team, and to candidates in emails and the careers portal.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Name" name="name" errors={form.fieldErrors}>
            <Input id="name" name="name" defaultValue={initial.name} required maxLength={120} />
          </Field>
          <Field label="Time zone" name="timeZone" errors={form.fieldErrors} hint="Dates and times are shown in this zone.">
            <NativeSelect id="timeZone" name="timeZone" defaultValue={initial.timeZone}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Language" name="locale" errors={form.fieldErrors}>
            <NativeSelect id="locale" name="locale" defaultValue={initial.locale}>
              {LOCALES.map((l) => (
                <option key={l} value={l}>
                  {l === "en-GB" ? "English (UK)" : "English (US)"}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Branding</CardTitle>
          <CardDescription>Used in emails and on the careers portal. Leave blank for the EMLYNK defaults.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Accent colour" name="accent" errors={form.fieldErrors} hint="One colour for buttons, like #ef4444.">
            <Input id="accent" name="accent" defaultValue={initial.accent} placeholder="#ef4444" />
          </Field>
          <Field label="Logo for dark backgrounds" name="logoOnDarkUrl" errors={form.fieldErrors} hint="A hosted PNG (https://…). Email apps block SVG.">
            <Input id="logoOnDarkUrl" name="logoOnDarkUrl" type="url" defaultValue={initial.logoOnDarkUrl} placeholder="https://" />
          </Field>
          <Field label="Email footer" name="emailFooter" errors={form.fieldErrors}>
            <Input id="emailFooter" name="emailFooter" defaultValue={initial.emailFooter} maxLength={300} />
          </Field>
        </CardContent>
        <CardFooter>
          <SubmitButton pending={form.pending} pendingLabel="Saving…">
            Save settings
          </SubmitButton>
        </CardFooter>
      </Card>
    </form>
  );
}
