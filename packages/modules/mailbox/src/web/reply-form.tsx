"use client";

import { useState } from "react";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Input } from "@emlynk/ui/ui/input";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { Textarea } from "@emlynk/ui/ui/textarea";
import { replyAction } from "./actions";
import type { Option } from "./screening-bar";

/** A reply: a template filled in for the sender, or written here. It goes out through the send queue. */
export function ReplyForm({ org, messageId, subject, templates }: { org: string; messageId: string; subject: string; templates: Option[] }) {
  const [templateId, setTemplateId] = useState("");
  const [key, setKey] = useState(0);
  const form = useActionForm(replyAction, org, { success: "Reply queued. It goes out within a minute or two.", onSuccess: () => (setKey((k) => k + 1), setTemplateId("")) });
  return (
    <form key={key} action={form.submit} className="grid gap-3">
      <input type="hidden" name="messageId" value={messageId} />
      <Field label="Template" name="templateId" errors={form.fieldErrors}>
        <NativeSelect id="templateId" name="templateId" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
          <option value="">Write a reply</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {!templateId && (
        <>
          <Field label="Subject" name="subject" errors={form.fieldErrors}>
            <Input id="subject" name="subject" defaultValue={/^re:/i.test(subject) ? subject : `Re: ${subject}`} maxLength={1000} />
          </Field>
          <Field label="Reply" name="body" errors={form.fieldErrors}>
            <Textarea id="body" name="body" rows={6} maxLength={20_000} required />
          </Field>
        </>
      )}
      <SubmitButton pending={form.pending} pendingLabel="Queuing…" className="w-fit">
        Send reply
      </SubmitButton>
    </form>
  );
}
