import Link from "next/link";
import { ClipboardList, Search } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePageModule, requirePagePermission } from "@emlynk/auth/next";
import { firstParam, pageFromSearch, type RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { formatRelative } from "@emlynk/ui/lib/format";
import { Button } from "@emlynk/ui/ui/button";
import { Card } from "@emlynk/ui/ui/card";
import { Input } from "@emlynk/ui/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { listAssessments } from "../server/queries";
import { NewAssessmentDialog } from "./new-assessment-dialog";
import { STATUS } from "./status";

export async function AssessmentsPage({ params, searchParams }: RoutePageProps) {
  const [{ org }, sp] = await Promise.all([params, searchParams]);
  await requirePageModule(org, "assessments");
  const ctx = await requirePagePermission(org, "assessments.assessments.view");
  const page = pageFromSearch(sp);
  const q = firstParam(sp.q)?.trim().slice(0, 100) || undefined;
  const assessments = await listAssessments(ctx, { ...page, q });
  const canManage = can(ctx, "assessments.assessments.manage");
  const base = `/${ctx.org.slug}/assessments`;

  return (
    <>
      <PageHeader
        title="Assessments"
        description="Tasks and questions candidates complete online, scored against your rubric."
        actions={canManage && <NewAssessmentDialog org={ctx.org.slug} />}
      />
      <form role="search" action={base} className="flex max-w-md gap-2">
        <Input name="q" defaultValue={q} placeholder="Search by title" aria-label="Search assessments" />
        <Button type="submit" variant="outline">
          <Search />
          Search
        </Button>
      </form>
      {assessments.items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={q ? "No matches" : "No assessments yet"}
          description={q ? `No assessment matches "${q}".` : canManage ? "Create one, then add tasks and a rubric." : "Nobody has built one yet."}
        />
      ) : (
        <Card className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Version</TableHead>
                <TableHead className="hidden sm:table-cell">Changed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assessments.items.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-medium">
                    <Link href={`${base}/${a.id}`} className="underline-offset-4 hover:underline">
                      {a.title}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge role={STATUS[a.status].role} label={STATUS[a.status].label} />
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {a.version === null ? "Not published" : `Version ${a.version}`}
                    {a.version !== null && a.hasUnpublishedChanges && <span className="ml-2 text-amber-700">· unpublished changes</span>}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{formatRelative(a.updatedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pager basePath={base} cursor={page.cursor} nextCursor={assessments.nextCursor} params={{ q }} />
    </>
  );
}
