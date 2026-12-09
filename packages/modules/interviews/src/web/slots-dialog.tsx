"use client";

import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { Field, SubmitButton, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Checkbox } from "@emlynk/ui/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@emlynk/ui/ui/dialog";
import { Input } from "@emlynk/ui/ui/input";
import { Label } from "@emlynk/ui/ui/label";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { Textarea } from "@emlynk/ui/ui/textarea";
import { createSlotsAction } from "./actions";

/** Opens one or more back-to-back slots with a panel. Times are in the organization's zone. */
export function SlotsDialog(props: { org: string; jobId: string; timeZone: string; steps: { id: string; name: string }[]; members: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"in_person" | "online">("online");
  const form = useActionForm(createSlotsAction, props.org, { success: (d) => `Opened ${d.created} slot${d.created === 1 ? "" : "s"}`, onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <CalendarPlus />
          Open slots
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <form action={form.submit} className="grid gap-4">
          <input type="hidden" name="jobId" value={props.jobId} />
          <DialogHeader>
            <DialogTitle>Open interview slots</DialogTitle>
            <DialogDescription>Candidates waiting for an interview choose from these. Times are in {props.timeZone}.</DialogDescription>
          </DialogHeader>
          {props.steps.length > 1 && (
            <Field label="Step" name="stepId" errors={form.fieldErrors}>
              <NativeSelect id="stepId" name="stepId" defaultValue="">
                <option value="">Any interview step</option>
                {props.steps.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date" name="date" errors={form.fieldErrors}>
              <Input id="date" name="date" type="date" required />
            </Field>
            <Field label="First start" name="start" errors={form.fieldErrors}>
              <Input id="start" name="start" type="time" step={300} required defaultValue="09:00" />
            </Field>
            <Field label="Minutes each" name="durationMinutes" errors={form.fieldErrors}>
              <Input id="durationMinutes" name="durationMinutes" type="number" min={10} max={480} defaultValue={45} required />
            </Field>
            <Field label="Break between (minutes)" name="gapMinutes" errors={form.fieldErrors}>
              <Input id="gapMinutes" name="gapMinutes" type="number" min={0} max={120} defaultValue={15} />
            </Field>
            <Field label="How many" name="count" errors={form.fieldErrors}>
              <Input id="count" name="count" type="number" min={1} max={16} defaultValue={4} required />
            </Field>
            <Field label="Where" name="mode" errors={form.fieldErrors}>
              <NativeSelect id="mode" name="mode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="online">Online</option>
                <option value="in_person">In person</option>
              </NativeSelect>
            </Field>
          </div>
          {mode === "online" ? (
            <Field label="Meeting link" name="meetingUrl" errors={form.fieldErrors}>
              <Input id="meetingUrl" name="meetingUrl" type="url" placeholder="https://" required maxLength={1000} />
            </Field>
          ) : (
            <Field label="Address" name="location" errors={form.fieldErrors}>
              <Input id="location" name="location" required maxLength={500} />
            </Field>
          )}
          <Field label="Instructions for the candidate" name="instructions" errors={form.fieldErrors}>
            <Textarea id="instructions" name="instructions" rows={2} maxLength={2000} />
          </Field>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Panel</legend>
            <div className="grid max-h-40 gap-2 overflow-y-auto sm:grid-cols-2">
              {props.members.map((m) => (
                <div key={m.id} className="flex items-center gap-2">
                  <Checkbox id={`panel-${m.id}`} name="panel" value={m.id} />
                  <Label htmlFor={`panel-${m.id}`} className="font-normal">
                    {m.name}
                  </Label>
                </div>
              ))}
            </div>
          </fieldset>
          <DialogFooter>
            <SubmitButton pending={form.pending} pendingLabel="Opening…">
              Open slots
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
