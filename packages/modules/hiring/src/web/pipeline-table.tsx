"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { toast, useAction } from "@emlynk/ui/forms";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Button } from "@emlynk/ui/ui/button";
import { Checkbox } from "@emlynk/ui/ui/checkbox";
import { Label } from "@emlynk/ui/ui/label";
import { NativeSelect } from "@emlynk/ui/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import type { ApplicationStatus } from "../domain";
import { moveApplicationsAction, setStatusAction } from "./actions";
import { applicationStatus } from "./labels";

export type PipelineItem = { id: string; name: string; email: string; status: ApplicationStatus; waiting: string };

/** One step's candidates, with a bar to move, hold, reject or hire the ones ticked. */
export function PipelineTable({
  org,
  jobId,
  currentStepId,
  steps,
  items,
  canMove,
}: {
  org: string;
  jobId: string;
  currentStepId: string | null;
  steps: { id: string; name: string }[];
  items: PipelineItem[];
  canMove: boolean;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const targets = steps.filter((s) => s.id !== currentStepId);
  const [target, setTarget] = useState(targets[0]?.id ?? "");
  const [sendEmail, setSendEmail] = useState(true);
  const move = useAction(moveApplicationsAction, org);
  const status = useAction(setStatusAction, org);
  const ids = [...selected];
  const all = items.length > 0 && selected.size === items.length;
  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const done = () => setSelected(new Set());
  const busy = move.pending || status.pending;

  return (
    <div className="grid gap-2">
      {canMove && selected.size > 0 && (
        <div role="toolbar" aria-label="Selected candidates" className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-2 text-sm">
          <span className="font-medium">{selected.size} selected</span>
          {targets.length > 0 && (
            <>
              <NativeSelect aria-label="Move to step" value={target} onChange={(e) => setTarget(e.target.value)} className="w-48">
                {targets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
              <div className="flex items-center gap-1.5">
                <Checkbox id={`send-email-${jobId}`} checked={sendEmail} onCheckedChange={(v) => setSendEmail(v === true)} />
                <Label htmlFor={`send-email-${jobId}`}>Send the step’s email</Label>
              </div>
              <Button
                size="sm"
                disabled={busy || !target}
                onClick={() =>
                  move.run(
                    { jobId, applicationIds: ids, stepId: target, sendEmail },
                    { onSuccess: (d) => (toast.success(d.queued ? `Moving ${d.queued} candidates. This takes a minute.` : `Moved ${d.moved}`), done()) },
                  )
                }
              >
                <ArrowRight />
                {move.pending ? "Moving…" : "Move"}
              </Button>
            </>
          )}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => status.run({ jobId, applicationIds: ids, status: "on_hold", note: "" }, { success: "Put on hold", onSuccess: done })}>
            Hold
          </Button>
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => status.run({ jobId, applicationIds: ids, status: "rejected", note: "" }, { success: "Rejected", onSuccess: done })}>
            Reject
          </Button>
        </div>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            {canMove && (
              <TableHead className="w-8">
                <Checkbox aria-label="Select all" checked={all} onCheckedChange={(v) => setSelected(v === true ? new Set(items.map((i) => i.id)) : new Set())} />
              </TableHead>
            )}
            <TableHead>Candidate</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="hidden sm:table-cell">In this step since</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((i) => (
            <TableRow key={i.id} data-state={selected.has(i.id) ? "selected" : undefined}>
              {canMove && (
                <TableCell>
                  <Checkbox aria-label={`Select ${i.name}`} checked={selected.has(i.id)} onCheckedChange={(v) => toggle(i.id, v === true)} />
                </TableCell>
              )}
              <TableCell>
                <Link href={`/${org}/jobs/${jobId}/applications/${i.id}`} className="font-medium underline-offset-4 hover:underline">
                  {i.name}
                </Link>
                <p className="text-xs text-muted-foreground">{i.email}</p>
              </TableCell>
              <TableCell>
                <StatusBadge {...applicationStatus(i.status)} />
              </TableCell>
              <TableCell className="hidden text-muted-foreground sm:table-cell">{i.waiting}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
