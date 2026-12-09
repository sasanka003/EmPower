"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { renderTemplate, TEMPLATE_PLACEHOLDERS, type TemplateFormat } from "@emlynk/email/template";
import { Field, SubmitButton, toast, useAction, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { Input } from "@emlynk/ui/ui/input";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { Textarea } from "@emlynk/ui/ui/textarea";
import type { Template } from "../server/templates";
import { createTemplateAction, deleteTemplateAction, updateTemplateAction } from "./actions";

const SAMPLE = { first_name: "Jane", last_name: "Perera", email: "jane@example.com", job_title: "QA Engineer", step_name: "Technical interview", subject: "Application" };

/** Writes a template, with a preview filled in for a sample candidate. */
export function TemplateEditor({ org, orgName, template }: { org: string; orgName: string; template: Template | null }) {
  const router = useRouter();
  const [subject, setSubject] = useState(template?.subject ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [format, setFormat] = useState<TemplateFormat>(template?.format ?? "text");
  const [revision, setRevision] = useState(template?.revision ?? 1);
  const remove = useAction(deleteTemplateAction, org);
  const created = useActionForm(createTemplateAction, org, { success: "Template saved", onSuccess: (d) => router.replace(`/${org}/email-templates/${d.id}`) });
  const updated = useActionForm(updateTemplateAction, org, { success: "Template saved", onSuccess: (d) => setRevision(d.revision) });
  const form = template ? updated : created;
  const preview = renderTemplate({ subject, body, format }, { ...SAMPLE, org_name: orgName });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form action={form.submit} className="grid content-start gap-4">
        {template && (
          <>
            <input type="hidden" name="templateId" value={template.id} />
            <input type="hidden" name="revision" value={revision} />
          </>
        )}
        <Field label="Name" name="name" errors={form.fieldErrors} hint="Only your team sees it, e.g. “Interview invitation”.">
          <Input id="name" name="name" defaultValue={template?.name} required maxLength={120} />
        </Field>
        <Field label="Subject" name="subject" errors={form.fieldErrors}>
          <Input id="subject" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} required maxLength={300} />
        </Field>
        <Field label="Format" name="format" errors={form.fieldErrors} hint="Rich text is HTML with its own design, sent as it is. Plain text goes in your branded layout.">
          <NativeSelect id="format" name="format" value={format} onChange={(e) => setFormat(e.target.value as TemplateFormat)}>
            <option value="text">Plain text</option>
            <option value="html">Rich text (HTML)</option>
          </NativeSelect>
        </Field>
        <Field label="Email" name="body" errors={form.fieldErrors}>
          <Textarea id="body" name="body" value={body} onChange={(e) => setBody(e.target.value)} rows={16} required className="font-mono text-xs" />
        </Field>
        <details className="rounded-lg bg-muted p-3 text-sm">
          <summary className="cursor-pointer font-medium">Placeholders</summary>
          <ul className="mt-2 grid gap-1">
            {TEMPLATE_PLACEHOLDERS.map((p) => (
              <li key={p.key} className="flex flex-wrap gap-x-2">
                <code className="text-xs">{`{{${p.key}}}`}</code>
                <span className="text-muted-foreground">{p.hint}</span>
              </li>
            ))}
          </ul>
        </details>
        <div className="flex justify-between gap-2">
          {template ? (
            <Button
              type="button"
              variant="destructive"
              disabled={remove.pending}
              onClick={() => {
                if (!window.confirm("Delete this template? Workflow steps that send it stop sending an email.")) return;
                remove.run({ templateId: template.id }, { onSuccess: () => (toast.success("Template deleted"), router.replace(`/${org}/email-templates`)) });
              }}
            >
              <Trash2 />
              Delete
            </Button>
          ) : (
            <span />
          )}
          <SubmitButton pending={form.pending} pendingLabel="Saving…">
            Save template
          </SubmitButton>
        </div>
      </form>
      <Card className="content-start">
        <CardHeader>
          <CardTitle className="text-base">Preview</CardTitle>
          <p className="text-sm text-muted-foreground">Subject: {preview.subject || "—"}</p>
        </CardHeader>
        <CardContent>
          {/* Sanitized by renderTemplate, the same way the server cleans it before sending. */}
          <div className="prose-sm max-w-none rounded-lg bg-background p-4 text-sm ring-1 ring-border" dangerouslySetInnerHTML={{ __html: preview.html }} />
        </CardContent>
      </Card>
    </div>
  );
}
