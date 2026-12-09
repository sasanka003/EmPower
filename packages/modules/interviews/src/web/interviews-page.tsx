import Link from "next/link";
import { connection } from "next/server";
import { CalendarCheck } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePageModule } from "@emlynk/auth/next";
import type { RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { listUpcoming } from "../server/interviews";
import { InterviewTable } from "./interview-table";

/** Upcoming interviews: yours as a panel member, and everyone's for people who can see them. */
export async function InterviewsPage({ params, searchParams }: RoutePageProps) {
  const [{ org }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePageModule(org, "interviews");
  await connection();
  const seesAll = can(ctx, "interviews.interviews.view");
  const all = seesAll && sp.view === "all";
  const items = await listUpcoming(ctx, { mine: !all });
  const tz = { locale: ctx.org.locale, timeZone: ctx.org.timeZone };
  const base = `/${ctx.org.slug}/interviews`;
  return (
    <>
      <PageHeader title="Interviews" description="Scheduled interviews from today on." />
      {seesAll && (
        <nav aria-label="Whose interviews" className="flex gap-2 text-sm">
          {[
            { label: "Yours", href: base, current: !all },
            { label: "Everyone's", href: `${base}?view=all`, current: all },
          ].map((t) => (
            <Link key={t.label} href={t.href} aria-current={t.current ? "page" : undefined} className="rounded-md px-3 py-1 text-muted-foreground hover:bg-muted aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:ring-1 aria-[current=page]:ring-border">
              {t.label}
            </Link>
          ))}
        </nav>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{all ? "Everyone's interviews" : "Your interviews"}</CardTitle>
        </CardHeader>
        <CardContent>
          {items.length === 0 ? (
            <EmptyState icon={CalendarCheck} title="Nothing scheduled" description={all ? "Booked interviews show here." : "Interviews you're on the panel for show here."} />
          ) : (
            <InterviewTable org={ctx.org.slug} tz={tz} items={items} canManage={can(ctx, "interviews.interviews.manage")} jobLink={(i) => `/${ctx.org.slug}/jobs/${i.jobId}/applications/${i.applicationId}`} />
          )}
        </CardContent>
      </Card>
    </>
  );
}
