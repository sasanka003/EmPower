import Link from "next/link";
import { Inbox, Settings } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePagePermission } from "@emlynk/auth/next";
import { pageFromSearch, type RoutePageProps } from "@emlynk/core";
import { openJobOptions } from "@emlynk/hiring";
import { templateOptions } from "@emlynk/notify";
import { formatRelative } from "@emlynk/ui/lib/format";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { Button } from "@emlynk/ui/ui/button";
import { Card } from "@emlynk/ui/ui/card";
import { connection } from "next/server";
import { MESSAGE_STATUS_LABELS, MESSAGE_STATUSES } from "../domain";
import { listAccounts } from "../server/accounts";
import { listMessages } from "../server/messages";
import { InboxTable } from "./inbox-table";
import { dateTime } from "./labels";
import { SyncButton } from "./sync-button";

export async function MailboxPage({ params, searchParams }: RoutePageProps) {
  const [{ org }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePagePermission(org, "mailbox.messages.view");
  await connection();
  const status = sp.status === "all" ? undefined : (MESSAGE_STATUSES.find((s) => s === sp.status) ?? "new");
  const page = pageFromSearch(sp);
  const canScreen = can(ctx, "mailbox.messages.screen");
  const [messages, accounts, jobs, templates] = await Promise.all([
    listMessages(ctx, { ...page, status }),
    listAccounts(ctx),
    canScreen && can(ctx, "hiring.applications.manage") ? openJobOptions(ctx) : Promise.resolve([]),
    canScreen ? templateOptions(ctx) : Promise.resolve([]),
  ]);
  const base = `/${ctx.org.slug}/mailbox`;
  const when = dateTime(ctx.org);
  const tabs = [...MESSAGE_STATUSES.map((s) => ({ value: s as string, label: MESSAGE_STATUS_LABELS[s] })), { value: "all", label: "All" }];
  const current = status ?? "all";

  return (
    <>
      <PageHeader
        title="Mailbox"
        description="Emails to your hiring address, checked every five minutes. Shortlist senders into a job, or reject them with a reply."
        actions={
          can(ctx, "mailbox.settings.manage") && (
            <Button variant="outline" asChild>
              <Link href={`${base}/settings`}>
                <Settings />
                Settings
              </Link>
            </Button>
          )
        }
      />
      {accounts.length > 0 && (
        <ul className="grid gap-2 text-sm" aria-label="Connected mailboxes">
          {accounts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-3 py-2 ring-1 ring-border">
              <span>
                <span className="font-medium">{a.address}</span>
                <span className="text-muted-foreground">
                  {" · "}
                  {!a.enabled ? "Paused" : a.lastSyncedAt ? `Checked ${formatRelative(a.lastSyncedAt)}` : "Not checked yet"}
                </span>
                {a.syncError && <span className="block text-xs text-destructive">Last check failed: {a.syncError}</span>}
              </span>
              {canScreen && a.enabled && <SyncButton org={ctx.org.slug} accountId={a.id} address={a.address} />}
            </li>
          ))}
        </ul>
      )}
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Link
            key={t.value}
            href={`${base}?status=${t.value}`}
            aria-current={current === t.value ? "page" : undefined}
            className="rounded-md px-3 py-1 text-sm text-muted-foreground hover:bg-muted aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:ring-1 aria-[current=page]:ring-border"
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {messages.items.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={accounts.length ? "Nothing here" : "No mailbox connected"}
          description={accounts.length ? "New emails show up after the next check." : "Connect your hiring address in Mailbox settings."}
        />
      ) : (
        <Card className="p-2">
          <InboxTable
            org={ctx.org.slug}
            canScreen={canScreen}
            jobs={jobs.map((j) => ({ id: j.id, name: j.title }))}
            templates={templates}
            rows={messages.items.map((m) => ({ id: m.id, from: m.fromName || m.fromEmail, subject: m.subject, snippet: m.snippet, received: when.format(new Date(m.receivedAt)), status: m.status }))}
          />
        </Card>
      )}
      <Pager basePath={base} cursor={page.cursor} nextCursor={messages.nextCursor} params={{ status: current }} />
    </>
  );
}
