import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, UserPlus } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePageModule, requirePagePermission } from "@emlynk/auth/next";
import { pageFromSearch, uuidSchema, type RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Card } from "@emlynk/ui/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { formatInZone } from "../domain";
import { listInvites } from "../server/invites";
import { getAssessment } from "../server/queries";
import { InviteDialog, WithdrawButton } from "./invite-dialog";
import { formatScore, submissionStatus } from "./review-status";

/** Who was invited to one assessment, and where each of them stands. */
export async function AssessmentCandidatesPage({ params, searchParams }: RoutePageProps<{ org: string; assessmentId: string }>) {
  const [{ org, assessmentId }, sp] = await Promise.all([params, searchParams]);
  await requirePageModule(org, "assessments");
  const ctx = await requirePagePermission(org, "assessments.assessments.view");
  if (!uuidSchema.safeParse(assessmentId).success) notFound();
  const assessment = await getAssessment(ctx, assessmentId);
  if (!assessment) notFound();
  const page = pageFromSearch(sp);
  const invites = await listInvites(ctx, assessment.id, page);
  const canInvite = can(ctx, "assessments.invites.manage") && can(ctx, "talent.candidates.manage");
  const canSeeWork = can(ctx, "assessments.submissions.view");
  const base = `/${ctx.org.slug}/assessments/${assessment.id}`;

  return (
    <>
      <Link href={base} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        {assessment.title}
      </Link>
      <PageHeader
        title="Candidates"
        description={
          assessment.status === "live"
            ? "Invite people by email. They sign in to your candidate portal to take it."
            : "Open the assessment to candidates before inviting anyone."
        }
        actions={canInvite && assessment.status === "live" && <InviteDialog org={ctx.org.slug} assessmentId={assessment.id} />}
      />
      {invites.items.length === 0 ? (
        <EmptyState icon={UserPlus} title="Nobody invited yet" description="People you invite appear here, with where they are in the assessment." />
      ) : (
        <Card className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Candidate</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Score</TableHead>
                <TableHead className="hidden sm:table-cell">Invited</TableHead>
                <TableHead className="w-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invites.items.map((i) => {
                const status = i.attempt ? submissionStatus(i.attempt) : { role: "neutral" as const, label: "Not started" };
                return (
                  <TableRow key={i.candidateId}>
                    <TableCell>
                      <div className="grid">
                        <span className="font-medium">
                          {i.attempt && canSeeWork ? (
                            <Link href={`/${ctx.org.slug}/submissions/${i.attempt.id}`} className="underline-offset-4 hover:underline">
                              {i.name}
                            </Link>
                          ) : (
                            i.name
                          )}
                        </span>
                        <span className="text-xs text-muted-foreground">{i.email}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge role={status.role} label={status.label} />
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {i.attempt && canSeeWork ? formatScore(i.attempt.totalScore, i.attempt.maxScore) : "—"}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">{formatInZone(i.invitedAt, ctx.org)}</TableCell>
                    <TableCell>{canInvite && !i.attempt && <WithdrawButton org={ctx.org.slug} assessmentId={assessment.id} candidateId={i.candidateId} name={i.name} />}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pager basePath={`${base}/candidates`} cursor={page.cursor} nextCursor={invites.nextCursor} />
    </>
  );
}
