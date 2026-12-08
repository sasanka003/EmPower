"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, DoorClosed, DoorOpen, MoreHorizontal, Settings, Trash2 } from "lucide-react";
import { Field, SubmitButton, useAction, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@emlynk/ui/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@emlynk/ui/ui/dropdown-menu";
import { Input } from "@emlynk/ui/ui/input";
import { Label } from "@emlynk/ui/ui/label";
import { Switch } from "@emlynk/ui/ui/switch";
import type { AssessmentStatus } from "../domain";
import { deleteAction, duplicateAction, setStatusAction, updateSettingsAction } from "./actions";
import { ConfirmDialog } from "./confirm-dialog";

type Props = {
  org: string;
  assessment: {
    id: string;
    title: string;
    slug: string;
    status: AssessmentStatus;
    published: boolean;
    aiEnabled: boolean;
    opensAt: string | null;
    closesAt: string | null;
  };
};

/** ISO → the value a datetime-local input shows, in the viewer's time zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AssessmentActions({ org, assessment: a }: Props) {
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const status = useAction(setStatusAction, org);
  const duplicate = useAction(duplicateAction, org);
  const remove = useAction(deleteAction, org);

  return (
    <>
      {a.published &&
        (a.status === "live" ? (
          <Button variant="outline" disabled={status.pending} onClick={() => status.run({ assessmentId: a.id, status: "offline" }, { success: "Closed to candidates" })}>
            <DoorClosed />
            Close
          </Button>
        ) : (
          <Button disabled={status.pending} onClick={() => status.run({ assessmentId: a.id, status: "live" }, { success: "Open to candidates" })}>
            <DoorOpen />
            Open to candidates
          </Button>
        ))}
      <Button variant="outline" onClick={() => setSettingsOpen(true)}>
        <Settings />
        Settings
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="More actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={duplicate.pending}
            onSelect={() => duplicate.run({ assessmentId: a.id }, { success: "Duplicated", onSuccess: (d) => router.push(`/${org}/assessments/${d.id}`) })}
          >
            <Copy />
            Duplicate
          </DropdownMenuItem>
          {!a.published && (
            <>
              <DropdownMenuSeparator />
              <ConfirmDialog
                trigger={
                  <DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}>
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                }
                title={`Delete “${a.title}”?`}
                description="It has never been published, so no candidate has seen it. Its files are deleted too."
                confirm="Delete"
                pending={remove.pending}
                onConfirm={() => remove.run({ assessmentId: a.id }, { success: "Deleted", onSuccess: () => router.push(`/${org}/assessments`) })}
              />
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <SettingsDialog org={org} assessment={a} open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}

function SettingsDialog({ org, assessment: a, open, onOpenChange }: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const form = useActionForm(updateSettingsAction, org, { success: "Saved", onSuccess: () => onOpenChange(false) });
  const [ai, setAi] = useState(a.aiEnabled);

  // datetime-local has no zone: send ISO, worked out in this browser's zone.
  function submit(data: FormData) {
    for (const key of ["opensAt", "closesAt"]) {
      const value = String(data.get(key) ?? "");
      data.set(key, value ? new Date(value).toISOString() : "");
    }
    data.set("aiEnabled", ai ? "on" : "");
    form.submit(data);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form action={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription>These apply straight away, without publishing.</DialogDescription>
          </DialogHeader>
          <input type="hidden" name="assessmentId" value={a.id} />
          <Field label="Title" name="title" errors={form.fieldErrors}>
            <Input id="title" name="title" required maxLength={200} defaultValue={a.title} />
          </Field>
          <Field label="Address" name="slug" errors={form.fieldErrors} hint="Used in the link candidates open. Lowercase letters, numbers and hyphens.">
            <Input id="slug" name="slug" required maxLength={80} defaultValue={a.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Opens (optional)" name="opensAt" errors={form.fieldErrors}>
              <Input id="opensAt" name="opensAt" type="datetime-local" defaultValue={toLocalInput(a.opensAt)} />
            </Field>
            <Field label="Closes (optional)" name="closesAt" errors={form.fieldErrors}>
              <Input id="closesAt" name="closesAt" type="datetime-local" defaultValue={toLocalInput(a.closesAt)} />
            </Field>
          </div>
          <div className="flex items-start gap-3">
            <Switch id="aiEnabled" checked={ai} onCheckedChange={setAi} className="mt-0.5" />
            <div className="grid gap-0.5">
              <Label htmlFor="aiEnabled">Score with AI</Label>
              <p className="text-xs text-muted-foreground">AI marks written answers against the rubric as soon as they&rsquo;re submitted. Reviewers can change any score.</p>
            </div>
          </div>
          <DialogFooter>
            <SubmitButton pending={form.pending} pendingLabel="Saving…">
              Save
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
