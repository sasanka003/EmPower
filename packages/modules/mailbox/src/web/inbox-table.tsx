"use client";

import { useState } from "react";
import Link from "next/link";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Checkbox } from "@emlynk/ui/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { MESSAGE_STATUS_LABELS, type MessageStatus } from "../domain";
import { messageStatusRole } from "./labels";
import { ScreeningBar, type Option } from "./screening-bar";

export type InboxRow = { id: string; from: string; subject: string; snippet: string; received: string; status: MessageStatus };

export function InboxTable({ org, rows, canScreen, jobs, templates }: { org: string; rows: InboxRow[]; canScreen: boolean; jobs: Option[]; templates: Option[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  return (
    <div className="grid gap-2">
      {canScreen && selected.size > 0 && <ScreeningBar org={org} ids={[...selected]} jobs={jobs} templates={templates} onDone={() => setSelected(new Set())} />}
      <Table>
        <TableHeader>
          <TableRow>
            {canScreen && (
              <TableHead className="w-8">
                <Checkbox aria-label="Select all" checked={rows.length > 0 && selected.size === rows.length} onCheckedChange={(v) => setSelected(v === true ? new Set(rows.map((r) => r.id)) : new Set())} />
              </TableHead>
            )}
            <TableHead>From</TableHead>
            <TableHead>Subject</TableHead>
            <TableHead className="hidden sm:table-cell">Received</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id} data-state={selected.has(r.id) ? "selected" : undefined}>
              {canScreen && (
                <TableCell>
                  <Checkbox aria-label={`Select the email from ${r.from}`} checked={selected.has(r.id)} onCheckedChange={(v) => toggle(r.id, v === true)} />
                </TableCell>
              )}
              <TableCell className="max-w-48 truncate font-medium">{r.from}</TableCell>
              <TableCell className="max-w-md">
                <Link href={`/${org}/mailbox/${r.id}`} className="underline-offset-4 hover:underline">
                  {r.subject || "(no subject)"}
                </Link>
                <p className="truncate text-xs text-muted-foreground">{r.snippet}</p>
              </TableCell>
              <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">{r.received}</TableCell>
              <TableCell>
                <StatusBadge role={messageStatusRole(r.status)} label={MESSAGE_STATUS_LABELS[r.status]} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
