import Link from "next/link";
import { Bell } from "lucide-react";
import { requireOrgContext } from "@emlynk/auth/next";
import { pageFromSearch, type RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { Card, CardContent } from "@emlynk/ui/ui/card";
import { cn } from "@emlynk/ui/lib/utils";
import { listMyNotifications } from "../server/queries";
import { MarkAllRead } from "./mark-all-read";

export async function NotificationsPage({ params, searchParams }: RoutePageProps) {
  const [{ org }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requireOrgContext(org);
  const page = pageFromSearch(sp);
  const items = await listMyNotifications(ctx, page);
  const when = new Intl.DateTimeFormat(ctx.org.locale, { dateStyle: "medium", timeStyle: "short", timeZone: ctx.org.timeZone });
  const anyUnread = items.items.some((n) => !n.readAt);

  return (
    <>
      <PageHeader title="Notifications" actions={anyUnread ? <MarkAllRead org={ctx.org.slug} /> : undefined} />
      {items.items.length === 0 ? (
        <EmptyState icon={Bell} title="You're all caught up" description="Approvals, interviews and other things that need you appear here." />
      ) : (
        <Card className="p-0">
          <CardContent className="divide-y p-0">
            {items.items.map((n) => {
              const content = (
                <div className="grid gap-0.5 px-4 py-3">
                  <div className="flex items-center gap-2">
                    {!n.readAt && <span className="size-2 rounded-full bg-brand-accent" aria-label="Unread" />}
                    <span className={cn("text-sm", !n.readAt && "font-medium")}>{n.title}</span>
                  </div>
                  {n.body && <p className="text-sm text-muted-foreground">{n.body}</p>}
                  <time className="text-xs text-muted-foreground" dateTime={n.createdAt}>
                    {when.format(new Date(n.createdAt))}
                  </time>
                </div>
              );
              return n.link ? (
                <Link key={n.id} href={`/${ctx.org.slug}/${n.link}`} className="block hover:bg-muted">
                  {content}
                </Link>
              ) : (
                <div key={n.id}>{content}</div>
              );
            })}
          </CardContent>
        </Card>
      )}
      <Pager basePath={`/${ctx.org.slug}/notifications`} cursor={page.cursor} nextCursor={items.nextCursor} />
    </>
  );
}
