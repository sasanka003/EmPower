import { ScrollText } from "lucide-react";
import { requirePagePermission } from "@emlynk/auth/next";
import { pageFromSearch, type RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { Card } from "@emlynk/ui/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { listAudit } from "../server/queries";

/** "identity.member_role_changed" → "Member role changed" */
function describe(action: string): string {
  const words = action.split(".").slice(1).join(" ").replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export async function AuditPage({ params, searchParams }: RoutePageProps) {
  const [{ org }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePagePermission(org, "identity.audit.view");
  const page = { ...pageFromSearch(sp), limit: 50 };
  const entries = await listAudit(ctx, page);
  const when = new Intl.DateTimeFormat(ctx.org.locale, { dateStyle: "medium", timeStyle: "short", timeZone: ctx.org.timeZone });

  return (
    <>
      <PageHeader title="Audit log" description="Who changed what, newest first." />
      {entries.items.length === 0 ? (
        <EmptyState icon={ScrollText} title="Nothing recorded yet" description="Changes to the team, roles and settings appear here." />
      ) : (
        <Card className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Who</TableHead>
                <TableHead>What</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.items.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{when.format(new Date(e.createdAt))}</TableCell>
                  <TableCell>{e.actorName}</TableCell>
                  <TableCell>{describe(e.action)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pager basePath={`/${ctx.org.slug}/audit`} cursor={page.cursor} nextCursor={entries.nextCursor} />
    </>
  );
}
