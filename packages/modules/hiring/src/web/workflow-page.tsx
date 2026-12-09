import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requirePagePermission } from "@emlynk/auth/next";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { getWorkflow } from "../server/workflows";
import { stepOptions } from "./step-options";
import { WorkflowForm } from "./workflow-form";

/** `workflowId` "new" starts a blank workflow. */
export async function WorkflowPage({ params }: RoutePageProps<{ org: string; workflowId: string }>) {
  const { org, workflowId } = await params;
  const ctx = await requirePagePermission(org, "hiring.workflows.manage");
  const isNew = workflowId === "new";
  if (!isNew && !uuidSchema.safeParse(workflowId).success) notFound();
  const [workflow, options] = await Promise.all([isNew ? null : getWorkflow(ctx, workflowId), stepOptions(ctx)]);
  if (!isNew && !workflow) notFound();
  return (
    <>
      <Link href={`/${ctx.org.slug}/workflows`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        Workflows
      </Link>
      <PageHeader title={workflow?.name ?? "New workflow"} />
      <WorkflowForm org={ctx.org.slug} workflow={workflow} options={options} />
    </>
  );
}
