"use client";

import { useState } from "react";
import { Field, SubmitButton, toast, useAction, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { Checkbox } from "@emlynk/ui/ui/checkbox";
import { Label } from "@emlynk/ui/ui/label";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { Textarea } from "@emlynk/ui/ui/textarea";
import { canSetStatus, type ApplicationStatus } from "../domain";
import { addNoteAction, moveApplicationsAction, setStatusAction } from "./actions";

const STATUS_BUTTONS: { status: ApplicationStatus; label: string; variant: "default" | "outline" | "destructive" }[] = [
  { status: "hired", label: "Hire", variant: "default" },
  { status: "on_hold", label: "Hold", variant: "outline" },
  { status: "active", label: "Make active", variant: "outline" },
  { status: "withdrawn", label: "Withdrew", variant: "outline" },
  { status: "rejected", label: "Reject", variant: "destructive" },
];

export function ApplicationActions(props: { org: string; jobId: string; applicationId: string; status: ApplicationStatus; currentStepId: string | null; steps: { id: string; name: string }[] }) {
  const { org, jobId, applicationId, status } = props;
  const targets = props.steps.filter((s) => s.id !== props.currentStepId);
  const [target, setTarget] = useState(targets[0]?.id ?? "");
  const [sendEmail, setSendEmail] = useState(true);
  const move = useAction(moveApplicationsAction, org);
  const setStatus = useAction(setStatusAction, org);
  const [noteKey, setNoteKey] = useState(0);
  const note = useActionForm(addNoteAction, org, { success: "Note added", onSuccess: () => setNoteKey((k) => k + 1) });
  const moveable = status !== "hired" && status !== "withdrawn";

  return (
    <div className="grid content-start gap-4">
      {moveable && targets.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Move</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <NativeSelect aria-label="Move to step" value={target} onChange={(e) => setTarget(e.target.value)}>
              {targets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
            <div className="flex items-center gap-2">
              <Checkbox id={`send-${applicationId}`} checked={sendEmail} onCheckedChange={(v) => setSendEmail(v === true)} />
              <Label htmlFor={`send-${applicationId}`}>Send the step’s email</Label>
            </div>
            <Button
              disabled={move.pending || !target}
              onClick={() => move.run({ jobId, applicationIds: [applicationId], stepId: target, sendEmail }, { onSuccess: () => toast.success("Moved") })}
            >
              {move.pending ? "Moving…" : "Move"}
            </Button>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Status</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {STATUS_BUTTONS.filter((b) => canSetStatus(status, b.status)).map((b) => (
            <Button
              key={b.status}
              size="sm"
              variant={b.variant}
              disabled={setStatus.pending}
              onClick={() => setStatus.run({ jobId, applicationIds: [applicationId], status: b.status, note: "" }, { success: "Status changed" })}
            >
              {b.label}
            </Button>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Note</CardTitle>
        </CardHeader>
        <CardContent>
          <form key={noteKey} action={note.submit} className="grid gap-2">
            <input type="hidden" name="applicationId" value={applicationId} />
            <Field label="Only your team sees notes" name="note" errors={note.fieldErrors}>
              <Textarea id="note" name="note" rows={3} maxLength={4000} required />
            </Field>
            <SubmitButton pending={note.pending} pendingLabel="Adding…" variant="outline" className="w-fit">
              Add note
            </SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
