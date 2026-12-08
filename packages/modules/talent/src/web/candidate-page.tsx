import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePageModule, requirePagePermission } from "@emlynk/auth/next";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { formatTimestamp } from "@emlynk/ui/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { fullName } from "../domain";
import { getCandidate } from "../server/queries";
import { CandidateDialog } from "./candidate-dialog";
import { PortalInviteButton } from "./portal-invite-button";
import { PORTAL_STATUS } from "./portal-status";

const SOURCE: Record<string, string> = {
  manual: "Added by hand",
  assessment: "Invited to an assessment",
  application: "Applied for a job",
  email: "Sent an email",
  import: "Imported",
};

export async function CandidatePage({ params }: RoutePageProps<{ org: string; candidateId: string }>) {
  const { org, candidateId } = await params;
  await requirePageModule(org, "talent");
  const ctx = await requirePagePermission(org, "talent.candidates.view");
  if (!uuidSchema.safeParse(candidateId).success) notFound();
  const candidate = await getCandidate(ctx, candidateId);
  if (!candidate) notFound();
  const canManage = can(ctx, "talent.candidates.manage");

  return (
    <>
      <Link href={`/${ctx.org.slug}/talent`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        Candidates
      </Link>
      <PageHeader
        title={fullName(candidate)}
        description={candidate.email}
        actions={
          canManage && (
            <>
              <PortalInviteButton org={ctx.org.slug} candidateId={candidate.id} state={candidate.portal} />
              <CandidateDialog
                org={ctx.org.slug}
                candidate={{
                  id: candidate.id,
                  firstName: candidate.firstName,
                  lastName: candidate.lastName,
                  email: candidate.email,
                  phone: candidate.phone,
                  emailLocked: candidate.portal === "active",
                }}
              />
            </>
          )
        }
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
            <Detail label="Email">{candidate.email}</Detail>
            <Detail label="Phone">{candidate.phone ?? "Not given"}</Detail>
            <Detail label="Candidate portal">
              <StatusBadge role={PORTAL_STATUS[candidate.portal].role} label={PORTAL_STATUS[candidate.portal].label} />
            </Detail>
            <Detail label="How they arrived">{SOURCE[candidate.source] ?? candidate.source}</Detail>
            <Detail label="Added">{formatTimestamp(candidate.createdAt)}</Detail>
          </dl>
        </CardContent>
      </Card>
    </>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
