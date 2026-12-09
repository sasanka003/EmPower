import Link from "next/link";
import { ChevronLeft, MailPlus } from "lucide-react";
import { requirePagePermission } from "@emlynk/auth/next";
import type { RoutePageProps } from "@emlynk/core";
import { formatRelative } from "@emlynk/ui/lib/format";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { connection } from "next/server";
import { listAccounts } from "../server/accounts";
import { AccountForm, AccountToggle } from "./account-form";

const PROVIDER_LABELS = { mailpit: "Mailpit (local testing)", zoho: "Zoho Mail" } as const;

export async function MailboxSettingsPage({ params }: RoutePageProps) {
  const { org } = await params;
  const ctx = await requirePagePermission(org, "mailbox.settings.manage");
  await connection();
  const accounts = await listAccounts(ctx);
  return (
    <>
      <Link href={`/${ctx.org.slug}/mailbox`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        Mailbox
      </Link>
      <PageHeader title="Mailbox settings" description="The hiring address we check for new email. Its sign-in details are set on the server." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Connected</CardTitle>
          </CardHeader>
          <CardContent>
            {accounts.length === 0 ? (
              <EmptyState icon={MailPlus} title="No mailbox yet" description="Connect your hiring address to start." />
            ) : (
              <ul className="grid gap-3">
                {accounts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-sm">
                    <span className="grid gap-0.5">
                      <span className="font-medium">{a.address}</span>
                      <span className="text-xs text-muted-foreground">
                        {PROVIDER_LABELS[a.provider]} · up to {a.sendPerMinute} replies a minute · {a.lastSyncedAt ? `checked ${formatRelative(a.lastSyncedAt)}` : "not checked yet"}
                      </span>
                      {a.syncError && <span className="text-xs text-destructive">{a.syncError}</span>}
                    </span>
                    <span className="flex items-center gap-2">
                      <StatusBadge role={a.enabled ? "progress" : "muted"} label={a.enabled ? "On" : "Paused"} />
                      <AccountToggle org={ctx.org.slug} accountId={a.id} enabled={a.enabled} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card className="content-start">
          <CardHeader>
            <CardTitle className="text-base">Connect a mailbox</CardTitle>
          </CardHeader>
          <CardContent>
            <AccountForm org={ctx.org.slug} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
