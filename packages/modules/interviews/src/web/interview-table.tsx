import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { formatSlot } from "../domain";
import type { InterviewListItem } from "../server/interviews";
import { InterviewActions } from "./interview-actions";
import { interviewStatus } from "./labels";

export function InterviewTable(props: { org: string; tz: { locale: string; timeZone: string }; items: InterviewListItem[]; canManage: boolean; jobLink?: (i: InterviewListItem) => string }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Candidate</TableHead>
          <TableHead>When</TableHead>
          <TableHead className="hidden md:table-cell">Where</TableHead>
          <TableHead>Status</TableHead>
          {props.canManage && <TableHead className="w-10" />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {props.items.map((i) => (
          <TableRow key={i.id}>
            <TableCell className="font-medium">
              {props.jobLink ? (
                <a href={props.jobLink(i)} className="underline-offset-4 hover:underline">
                  {i.candidateName}
                </a>
              ) : (
                i.candidateName
              )}
            </TableCell>
            <TableCell className="text-muted-foreground">{i.startsAt && i.endsAt ? formatSlot(i.startsAt, i.endsAt, props.tz) : "—"}</TableCell>
            <TableCell className="hidden max-w-64 truncate text-muted-foreground md:table-cell">
              {i.mode === "online" ? (
                <a href={i.meetingUrl} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                  Online
                </a>
              ) : (
                i.location || "—"
              )}
            </TableCell>
            <TableCell>
              <StatusBadge {...interviewStatus(i.status)} />
            </TableCell>
            {props.canManage && (
              <TableCell>
                <InterviewActions org={props.org} interviewId={i.id} status={i.status} name={i.candidateName} />
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
