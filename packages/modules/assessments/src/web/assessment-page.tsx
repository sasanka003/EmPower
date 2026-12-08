import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Users } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePageModule, requirePagePermission } from "@emlynk/auth/next";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { formatTimestamp } from "@emlynk/ui/lib/format";
import { Button } from "@emlynk/ui/ui/button";
import { getAssessment, getImageUrls } from "../server/queries";
import { AssessmentActions } from "./assessment-actions";
import { AssessmentEditor } from "./editor/editor";
import { STATUS } from "./status";

export async function AssessmentPage({ params }: RoutePageProps<{ org: string; assessmentId: string }>) {
  const { org, assessmentId } = await params;
  await requirePageModule(org, "assessments");
  const ctx = await requirePagePermission(org, "assessments.assessments.view");
  if (!uuidSchema.safeParse(assessmentId).success) notFound();
  const assessment = await getAssessment(ctx, assessmentId);
  if (!assessment) notFound();
  const canManage = can(ctx, "assessments.assessments.manage");
  const imageUrls = await getImageUrls(ctx, assessment);

  const published = assessment.version !== null;
  const versionLine = published
    ? `Version ${assessment.version}, published ${formatTimestamp(assessment.publishedAt!)}${assessment.hasUnpublishedChanges ? " · has unpublished changes" : ""}`
    : "Not published yet";

  return (
    <>
      <Link href={`/${ctx.org.slug}/assessments`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        Assessments
      </Link>
      <PageHeader
        title={assessment.title}
        description={versionLine}
        actions={
          <>
            <StatusBadge role={STATUS[assessment.status].role} label={STATUS[assessment.status].label} />
            {published && (
              <Button asChild variant="outline">
                <Link href={`/${ctx.org.slug}/assessments/${assessment.id}/candidates`}>
                  <Users />
                  Candidates
                </Link>
              </Button>
            )}
            {canManage && (
              <AssessmentActions
                org={ctx.org.slug}
                assessment={{
                  id: assessment.id,
                  title: assessment.title,
                  slug: assessment.slug,
                  status: assessment.status,
                  published,
                  aiEnabled: assessment.aiEnabled,
                  opensAt: assessment.opensAt,
                  closesAt: assessment.closesAt,
                }}
              />
            )}
          </>
        }
      />
      {/* The editor keeps its own state: refreshes after each save don't reset what you're typing. */}
      <AssessmentEditor
        org={ctx.org.slug}
        assessmentId={assessment.id}
        draft={assessment.draft}
        revision={assessment.revision}
        readOnly={!canManage}
        imageUrls={imageUrls}
        published={published}
        hasUnpublishedChanges={assessment.hasUnpublishedChanges}
      />
    </>
  );
}
