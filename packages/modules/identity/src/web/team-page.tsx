import { Users } from "lucide-react";
import { isOwner } from "@emlynk/auth";
import { requirePagePermission } from "@emlynk/auth/next";
import { pageFromSearch, type RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Pager } from "@emlynk/ui/shell/pager";
import { StatusBadge, type StatusRole } from "@emlynk/ui/shell/status-badge";
import { Card } from "@emlynk/ui/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { memberEditability, roleAssignability, type Actor, type MemberStatus } from "../domain";
import { listMembers, listRoles } from "../server/queries";
import { InviteMemberDialog } from "./invite-member-dialog";
import { MemberControls } from "./member-controls";

const STATUS: Record<MemberStatus, { role: StatusRole; label: string }> = {
  invited: { role: "info", label: "Invited" },
  active: { role: "success", label: "Active" },
  disabled: { role: "muted", label: "Deactivated" },
};

export async function TeamPage({ params, searchParams }: RoutePageProps) {
  const [{ org }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePagePermission(org, "identity.team.manage");
  const page = pageFromSearch(sp);
  const [members, roles] = await Promise.all([listMembers(ctx, page), listRoles(ctx)]);

  const me: Actor = { isOwner: isOwner(ctx), userId: ctx.user.id, permissions: ctx.permissions };
  const assignable = roles.filter((r) => roleAssignability(me, r).ok).map((r) => ({ id: r.id, name: r.name }));

  return (
    <>
      <PageHeader
        title="Team"
        description={`Everyone with access to ${ctx.org.name}, and what their role lets them do.`}
        actions={<InviteMemberDialog org={ctx.org.slug} roles={assignable} />}
      />
      {members.items.length === 0 ? (
        <EmptyState icon={Users} title="No one here yet" description="Invite your colleagues. They get an email with a link to set their password." />
      ) : (
        <Card className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.items.map((m) => {
                const editable = memberEditability(me, { userId: m.userId, role: { key: m.role.key, permissions: roles.find((r) => r.id === m.role.id)?.permissions ?? [] } });
                return (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">
                      {m.fullName || m.email}
                      {m.userId === ctx.user.id && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{m.email}</TableCell>
                    <TableCell>{m.role.name}</TableCell>
                    <TableCell>
                      <StatusBadge role={STATUS[m.status].role} label={STATUS[m.status].label} />
                    </TableCell>
                    <TableCell>
                      <MemberControls
                        org={ctx.org.slug}
                        member={{ id: m.id, name: m.fullName || m.email, status: m.status, roleId: m.role.id }}
                        roles={assignable}
                        disabledReason={editable.ok ? null : editable.reason}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pager basePath={`/${ctx.org.slug}/team`} cursor={page.cursor} nextCursor={members.nextCursor} />
    </>
  );
}
