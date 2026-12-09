import Link from "next/link";
import { Mail, Plus } from "lucide-react";
import { requirePagePermission } from "@emlynk/auth/next";
import { pageFromSearch, type RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { Badge } from "@emlynk/ui/ui/badge";
import { Button } from "@emlynk/ui/ui/button";
import { Card } from "@emlynk/ui/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { listTemplates } from "../server/templates";

export async function EmailTemplatesPage({ params, searchParams }: RoutePageProps) {
  const [{ org }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePagePermission(org, "notify.templates.manage");
  const page = pageFromSearch(sp);
  const list = await listTemplates(ctx, page);
  const base = `/${ctx.org.slug}/email-templates`;
  const updated = new Intl.DateTimeFormat(ctx.org.locale, { dateStyle: "medium", timeZone: ctx.org.timeZone });

  return (
    <>
      <PageHeader
        title="Email templates"
        description="Emails your workflows, interviews and mailbox send. {{first_name}} and the other placeholders are filled in for each person."
        actions={
          <Button asChild>
            <Link href={`${base}/new`}>
              <Plus />
              New template
            </Link>
          </Button>
        }
      />
      {list.items.length === 0 ? (
        <EmptyState icon={Mail} title="No templates yet" description="Write one, or import a starter kit from the console." />
      ) : (
        <Card className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Subject</TableHead>
                <TableHead className="hidden sm:table-cell">Updated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-medium">
                    <Link href={`${base}/${t.id}`} className="underline-offset-4 hover:underline">
                      {t.name}
                    </Link>
                    {t.format === "html" && (
                      <Badge variant="secondary" className="ml-2">
                        Rich text
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden max-w-96 truncate text-muted-foreground md:table-cell">{t.subject}</TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{updated.format(new Date(t.updatedAt))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pager basePath={base} cursor={page.cursor} nextCursor={list.nextCursor} />
    </>
  );
}
