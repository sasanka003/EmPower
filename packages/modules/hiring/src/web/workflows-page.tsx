import Link from "next/link";
import { Plus, Workflow as WorkflowIcon } from "lucide-react";
import { requirePagePermission } from "@emlynk/auth/next";
import type { RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Button } from "@emlynk/ui/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { listWorkflows } from "../server/workflows";

export async function WorkflowsPage({ params }: RoutePageProps) {
  const { org } = await params;
  const ctx = await requirePagePermission(org, "hiring.workflows.manage");
  const workflows = await listWorkflows(ctx, { includeArchived: true });
  const base = `/${ctx.org.slug}/workflows`;
  return (
    <>
      <PageHeader
        title="Workflows"
        description="The steps candidates go through. A new job copies its workflow's steps, so changing a workflow doesn't change jobs already made."
        actions={
          <Button asChild>
            <Link href={`${base}/new`}>
              <Plus />
              New workflow
            </Link>
          </Button>
        }
      />
      {workflows.length === 0 ? (
        <EmptyState icon={WorkflowIcon} title="No workflows yet" description="Make one to reuse its steps in every job like it." />
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Workflows">
          {workflows.map((w) => (
            <Link key={w.id} href={`${base}/${w.id}`} className="rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
              <Card className="h-full transition-colors hover:bg-muted/50">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    {w.name}
                    {w.archived && <StatusBadge role="muted" label="Archived" />}
                  </CardTitle>
                  <CardDescription>{w.description || `${w.stepCount} step${w.stepCount === 1 ? "" : "s"}`}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </section>
      )}
    </>
  );
}
