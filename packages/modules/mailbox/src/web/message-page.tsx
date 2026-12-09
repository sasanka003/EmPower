import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Paperclip } from "lucide-react";
import { can } from "@emlynk/auth";
import { requirePagePermission } from "@emlynk/auth/next";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { openJobOptions } from "@emlynk/hiring";
import { templateOptions } from "@emlynk/notify";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { MESSAGE_STATUS_LABELS } from "../domain";
import { getMessage } from "../server/messages";
import { dateTime, messageStatusRole } from "./labels";
import { ReplyForm } from "./reply-form";
import { ScreeningBar } from "./screening-bar";

export async function MessagePage({ params }: RoutePageProps<{ org: string; messageId: string }>) {
  const { org, messageId } = await params;
  const ctx = await requirePagePermission(org, "mailbox.messages.view");
  if (!uuidSchema.safeParse(messageId).success) notFound();
  const m = await getMessage(ctx, messageId);
  if (!m) notFound();
  const canScreen = can(ctx, "mailbox.messages.screen");
  const [jobs, templates] = await Promise.all([
    canScreen && can(ctx, "hiring.applications.manage") ? openJobOptions(ctx) : Promise.resolve([]),
    canScreen ? templateOptions(ctx) : Promise.resolve([]),
  ]);
  return (
    <>
      <Link href={`/${ctx.org.slug}/mailbox`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        Mailbox
      </Link>
      <PageHeader
        title={m.subject || "(no subject)"}
        description={`${m.fromName ? `${m.fromName} <${m.fromEmail}>` : m.fromEmail} · ${dateTime(ctx.org).format(new Date(m.receivedAt))}`}
        actions={<StatusBadge role={messageStatusRole(m.status)} label={MESSAGE_STATUS_LABELS[m.status]} />}
      />
      {canScreen && <ScreeningBar org={ctx.org.slug} ids={[m.id]} jobs={jobs.map((j) => ({ id: j.id, name: j.title }))} templates={templates} />}
      {m.jobId && m.applicationId && (
        <p className="text-sm">
          <Link href={`/${ctx.org.slug}/jobs/${m.jobId}/applications/${m.applicationId}`} className="underline underline-offset-4">
            Open their application
          </Link>
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card>
          <CardContent className="min-w-0">
            {m.bodyHtml ? (
              // Sanitized when it was synced (allow-listed tags and attributes, no scripts or styles from outside).
              <div className="prose-sm max-w-none overflow-x-auto text-sm" dangerouslySetInnerHTML={{ __html: m.bodyHtml }} />
            ) : (
              <p className="text-sm whitespace-pre-wrap">{m.bodyText}</p>
            )}
            {m.attachments.length > 0 && (
              <ul className="mt-4 grid gap-1 text-xs text-muted-foreground">
                {m.attachments.map((a, i) => (
                  <li key={i} className="flex items-center gap-1">
                    <Paperclip className="size-3" aria-hidden />
                    {a.name}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        {canScreen && (
          <Card className="content-start">
            <CardHeader>
              <CardTitle className="text-base">Reply</CardTitle>
            </CardHeader>
            <CardContent>
              <ReplyForm org={ctx.org.slug} messageId={m.id} subject={m.subject} templates={templates} />
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
