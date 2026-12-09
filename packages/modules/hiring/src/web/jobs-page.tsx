import Link from "next/link";
import { Briefcase } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePagePermission } from "@emlynk/auth/next";
import { pageFromSearch, type RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Card } from "@emlynk/ui/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { JOB_STATUSES, type JobStatus } from "../domain";
import { listJobs } from "../server/jobs";
import { listWorkflows } from "../server/workflows";
import { dateFormat, JOB_STATUS } from "./labels";
import { NewJobDialog } from "./new-job-dialog";

export async function JobsPage({ params, searchParams }: RoutePageProps) {
  const [{ org }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePagePermission(org, "hiring.jobs.view");
  const page = pageFromSearch(sp);
  const status = JOB_STATUSES.find((s) => s === sp.status);
  const canManage = can(ctx, "hiring.jobs.manage");
  const [jobs, workflows] = await Promise.all([listJobs(ctx, { ...page, status }), canManage ? listWorkflows(ctx) : Promise.resolve([])]);
  const base = `/${ctx.org.slug}/jobs`;
  const date = dateFormat(ctx.org);
  const filters: { label: string; value?: JobStatus }[] = [{ label: "All" }, ...JOB_STATUSES.map((s) => ({ label: JOB_STATUS[s].label, value: s }))];

  return (
    <>
      <PageHeader title="Jobs" description="Each job has its own steps; candidates move through them." actions={canManage && <NewJobDialog org={ctx.org.slug} workflows={workflows} />} />
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <Link
            key={f.label}
            href={f.value ? `${base}?status=${f.value}` : base}
            aria-current={status === f.value ? "page" : undefined}
            className="rounded-md px-3 py-1 text-sm text-muted-foreground hover:bg-muted aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:ring-1 aria-[current=page]:ring-border"
          >
            {f.label}
          </Link>
        ))}
      </nav>
      {jobs.items.length === 0 ? (
        <EmptyState icon={Briefcase} title={status ? "No jobs here" : "No jobs yet"} description={canManage ? "Create a job to start adding candidates." : "Jobs your team creates show here."} />
      ) : (
        <Card className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobs.items.map((j) => (
                <TableRow key={j.id}>
                  <TableCell className="font-medium">
                    <Link href={`${base}/${j.id}`} className="underline-offset-4 hover:underline">
                      {j.title}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge {...JOB_STATUS[j.status]} />
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{date.format(new Date(j.createdAt))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pager basePath={base} cursor={page.cursor} nextCursor={jobs.nextCursor} params={{ status }} />
    </>
  );
}
