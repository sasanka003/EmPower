"use client";

import { useId, useState } from "react";
import { toast, useAction } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Checkbox } from "@emlynk/ui/ui/checkbox";
import { Label } from "@emlynk/ui/ui/label";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { archiveAction, rejectAction, shortlistAction } from "./actions";

export type Option = { id: string; name: string };

/** Shortlist into a job, reject (optionally answering with a template) or archive the chosen emails. */
export function ScreeningBar({ org, ids, jobs, templates, onDone }: { org: string; ids: string[]; jobs: Option[]; templates: Option[]; onDone?: () => void }) {
  const sendId = useId();
  const [jobId, setJobId] = useState(jobs[0]?.id ?? "");
  const [sendEmail, setSendEmail] = useState(true);
  const [templateId, setTemplateId] = useState("");
  const shortlist = useAction(shortlistAction, org);
  const reject = useAction(rejectAction, org);
  const archive = useAction(archiveAction, org);
  const busy = shortlist.pending || reject.pending || archive.pending;
  return (
    <div role="toolbar" aria-label="Selected emails" className="grid gap-2 rounded-lg bg-muted p-2 text-sm md:flex md:flex-wrap md:items-center">
      <span className="font-medium">{ids.length} selected</span>
      {jobs.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect aria-label="Job to shortlist into" value={jobId} onChange={(e) => setJobId(e.target.value)} className="w-48">
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </NativeSelect>
          <div className="flex items-center gap-1.5">
            <Checkbox id={sendId} checked={sendEmail} onCheckedChange={(v) => setSendEmail(v === true)} />
            <Label htmlFor={sendId}>Send the first step’s email</Label>
          </div>
          <Button
            size="sm"
            disabled={busy || !jobId}
            onClick={() =>
              shortlist.run({ messageIds: ids, jobId, sendEmail }, { onSuccess: (d) => (toast.success(`Shortlisted ${d.added}${d.already ? `, ${d.already} already in the job` : ""}`), onDone?.()) })
            }
          >
            {shortlist.pending ? "Shortlisting…" : "Shortlist"}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect aria-label="Answer rejected emails with" value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="w-48">
          <option value="">Reject without replying</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              Reply: {t.name}
            </option>
          ))}
        </NativeSelect>
        <Button size="sm" variant="destructive" disabled={busy} onClick={() => reject.run({ messageIds: ids, templateId: templateId || null }, { success: "Rejected", onSuccess: onDone })}>
          {reject.pending ? "Rejecting…" : "Reject"}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => archive.run({ messageIds: ids }, { success: "Archived", onSuccess: onDone })}>
          Archive
        </Button>
      </div>
    </div>
  );
}
