import Link from "next/link";
import { IdCard, Search } from "lucide-react";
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
import { candidateSearch, fullName } from "../domain";
import { listCandidates } from "../server/queries";
import { CandidateDialog } from "./candidate-dialog";
import { PORTAL_STATUS } from "./portal-status";

export async function CandidatesPage({ params, searchParams }: RoutePageProps) {
  const [{ org }, sp] = await Promise.all([params, searchParams]);
  await requirePageModule(org, "talent");
  const ctx = await requirePagePermission(org, "talent.candidates.view");
  const page = pageFromSearch(sp);
  const q = candidateSearch.parse(firstParam(sp.q));
  const candidates = await listCandidates(ctx, { ...page, q });
  const canManage = can(ctx, "talent.candidates.manage");
  const base = `/${ctx.org.slug}/talent`;

  return (
    <>
      <PageHeader
        title="Candidates"
        description={`Everyone ${ctx.org.name} is considering, and whether they've set up their portal account.`}
        actions={canManage && <CandidateDialog org={ctx.org.slug} />}
      />
      <form role="search" action={base} className="flex max-w-md gap-2">
        <Input name="q" defaultValue={q} placeholder="Search by name or email" aria-label="Search candidates" />
        <Button type="submit" variant="outline">
          <Search />
          Search
        </Button>
      </form>
      {candidates.items.length === 0 ? (
        <EmptyState
          icon={IdCard}
          title={q ? "No matches" : "No candidates yet"}
          description={q ? `No one matches "${q}".` : canManage ? "Add the first candidate, or invite people from an assessment." : "Nobody has been added yet."}
        />
      ) : (
        <Card className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Email</TableHead>
                <TableHead>Portal</TableHead>
                <TableHead className="hidden sm:table-cell">Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {candidates.items.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">
                    <Link href={`${base}/${c.id}`} className="underline-offset-4 hover:underline">
                      {fullName(c)}
                    </Link>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{c.email}</TableCell>
                  <TableCell>
                    <StatusBadge role={PORTAL_STATUS[c.portal].role} label={PORTAL_STATUS[c.portal].label} />
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{formatRelative(c.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pager basePath={base} cursor={page.cursor} nextCursor={candidates.nextCursor} params={{ q }} />
    </>
  );
}
