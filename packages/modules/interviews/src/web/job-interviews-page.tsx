import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CalendarClock, ChevronLeft, Users } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePagePermission } from "@emlynk/auth/next";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { getJob } from "@emlynk/hiring";
import { listMembers, memberNames } from "@emlynk/identity";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { formatSlot } from "../domain";
import { listJobInterviews } from "../server/interviews";
import { listSlots } from "../server/slots";
import { InterviewTable } from "./interview-table";
import { RemoveSlotButton } from "./interview-actions";
import { SlotsDialog } from "./slots-dialog";

/** A job's interview slots and interviews. */
export async function JobInterviewsPage({ params }: RoutePageProps<{ org: string; jobId: string }>) {
  const { org, jobId } = await params;
  const ctx = await requirePagePermission(org, "interviews.interviews.view");
  if (!uuidSchema.safeParse(jobId).success) notFound();
  await connection();
  const job = await getJob(ctx, jobId);
  if (!job) notFound();
  const canManage = can(ctx, "interviews.interviews.manage");
  const [slots, interviews, members] = await Promise.all([
    listSlots(ctx, job.id),
    listJobInterviews(ctx, job.id),
    canManage ? listMembers(ctx, { limit: 100, status: "active" }).then((p) => p.items.map((m) => ({ id: m.userId, name: m.fullName || m.email }))) : Promise.resolve([]),
  ]);
  const names = await memberNames(ctx, slots.flatMap((s) => s.panel));
  const interviewSteps = job.steps.filter((s) => s.kind === "interview").map((s) => ({ id: s.id, name: s.name }));
  const stepName = new Map(job.steps.map((s) => [s.id, s.name]));
  const tz = { locale: ctx.org.locale, timeZone: ctx.org.timeZone };

  return (
    <>
      <Link href={`/${ctx.org.slug}/jobs/${job.id}`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        {job.title}
      </Link>
      <PageHeader
        title="Interviews"
        description="Candidates entering an interview step get a link to choose one of the open slots."
        actions={canManage && <SlotsDialog org={ctx.org.slug} jobId={job.id} timeZone={ctx.org.timeZone} steps={interviewSteps} members={members} />}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Slots</CardTitle>
        </CardHeader>
        <CardContent>
          {slots.length === 0 ? (
            <EmptyState icon={CalendarClock} title="No upcoming slots" description="Open some so candidates can choose a time." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead className="hidden md:table-cell">Panel</TableHead>
                  <TableHead className="hidden sm:table-cell">Step</TableHead>
                  <TableHead>Status</TableHead>
                  {canManage && <TableHead className="w-20" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {slots.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      {formatSlot(s.startsAt, s.endsAt, tz)}
                      <p className="text-xs text-muted-foreground">{s.mode === "online" ? "Online" : s.location}</p>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{s.panel.map((u) => names.get(u) ?? "—").join(", ") || "—"}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">{s.stepId ? stepName.get(s.stepId) : "Any"}</TableCell>
                    <TableCell>
                      <StatusBadge role={s.status === "booked" ? "committed" : "progress"} label={s.status === "booked" ? "Booked" : "Open"} />
                    </TableCell>
                    {canManage && <TableCell>{s.status === "open" && <RemoveSlotButton org={ctx.org.slug} slotId={s.id} />}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Candidates</CardTitle>
        </CardHeader>
        <CardContent>
          {interviews.length === 0 ? (
            <EmptyState icon={Users} title="No interviews yet" description="Move candidates into an interview step to invite them." />
          ) : (
            <InterviewTable org={ctx.org.slug} tz={tz} items={interviews} canManage={canManage} jobLink={(i) => `/${ctx.org.slug}/jobs/${job.id}/applications/${i.applicationId}`} />
          )}
        </CardContent>
      </Card>
    </>
  );
}
