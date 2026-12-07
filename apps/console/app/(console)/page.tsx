import Link from "next/link";
import { Building2, Plus } from "lucide-react";
import { pageFromSearch } from "@emlynk/core";
import { listOrganizations, queueDepths } from "@emlynk/platform/system";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Button } from "@emlynk/ui/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { requireOperator } from "@/lib/operator";

export default async function OrganizationsPage({ searchParams }: PageProps<"/">) {
  await requireOperator();
  const page = pageFromSearch(await searchParams);
  const [orgs, queues] = await Promise.all([listOrganizations(page), queueDepths()]);

  return (
    <>
      <PageHeader
        title="Organizations"
        description="Every company on EMPOWER, the modules they use, and who owns them."
        actions={
          <Button asChild>
            <Link href="/orgs/new">
              <Plus />
              New organization
            </Link>
          </Button>
        }
      />

      {orgs.items.length === 0 ? (
        <EmptyState icon={Building2} title="No organizations yet" description="Create the first one, then invite its Owner." />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Address</TableHead>
                <TableHead>Country</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orgs.items.map((org) => (
                <TableRow key={org.id}>
                  <TableCell>
                    <Link href={`/orgs/${org.id}`} className="font-medium underline-offset-4 hover:underline">
                      {org.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">/{org.slug}</TableCell>
                  <TableCell>{org.country}</TableCell>
                  <TableCell>
                    <StatusBadge role={org.status === "active" ? "success" : "warning"} label={org.status === "active" ? "Active" : "Suspended"} dot />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pager basePath="/" cursor={page.cursor} nextCursor={orgs.nextCursor} />

      <Card>
        <CardHeader>
          <CardTitle>Background jobs</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-3">
            {queues.map((q) => (
              <div key={q.queue} className="rounded-lg border p-3">
                <dt className="text-xs text-muted-foreground">{q.queue}</dt>
                <dd className="text-lg font-semibold tabular-nums">
                  {q.depth}
                  {q.depth > 0 && q.oldest_seconds != null && (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">oldest {Math.round(q.oldest_seconds / 60)} min</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </>
  );
}
