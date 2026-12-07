import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock, Plus } from "lucide-react";
import { requirePagePermission } from "@emlynk/auth/next";
import { getCatalogue } from "@emlynk/platform";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Badge } from "@emlynk/ui/ui/badge";
import { Button } from "@emlynk/ui/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { getRole, listRoles } from "../server/queries";
import { RoleEditor } from "./role-editor";

export async function RolesPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requirePagePermission(org, "identity.roles.manage");
  const roles = await listRoles(ctx);

  return (
    <>
      <PageHeader
        title="Roles"
        description="A role is a set of permissions. Owner, Admin and Employee are built in; make your own for everyone else."
        actions={
          <Button asChild>
            <Link href={`/${ctx.org.slug}/roles/new`}>
              <Plus />
              New role
            </Link>
          </Button>
        }
      />
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Roles">
        {roles.map((r) => {
          const count = r.permissions.includes("*") ? "Every permission" : `${r.permissions.length} permission${r.permissions.length === 1 ? "" : "s"}`;
          const body = (
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {r.name}
                  {r.isSystem && (
                    <Badge variant="secondary">
                      <Lock aria-hidden />
                      Built in
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>{r.description || count}</CardDescription>
                {r.description && <p className="text-xs text-muted-foreground">{count}</p>}
              </CardHeader>
            </Card>
          );
          return r.isSystem ? (
            <div key={r.id}>{body}</div>
          ) : (
            <Link key={r.id} href={`/${ctx.org.slug}/roles/${r.id}`} className="rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
              {body}
            </Link>
          );
        })}
      </section>
    </>
  );
}

export async function RoleEditorPage({ params }: { params: Promise<{ org: string; roleId?: string }> }) {
  const { org, roleId } = await params;
  const ctx = await requirePagePermission(org, "identity.roles.manage");
  const [catalogue, role] = await Promise.all([getCatalogue(ctx), roleId ? getRole(ctx, roleId) : Promise.resolve(null)]);
  if (roleId && (!role || role.isSystem)) notFound();

  const groups = catalogue.modules
    .map((m) => ({
      module: m.name,
      permissions: catalogue.permissions
        .filter((p) => p.module === m.key)
        .map((p) => ({ key: p.key, label: p.label, description: p.description, implies: p.implies, allowed: ctx.permissions.has(p.key as never) })),
    }))
    .filter((g) => g.permissions.length > 0);

  return (
    <>
      <PageHeader
        title={role ? `Edit ${role.name}` : "New role"}
        description="Tick what people with this role may do. Permissions you don't have yourself can't be given."
      />
      <RoleEditor
        org={ctx.org.slug}
        role={role ? { id: role.id, name: role.name, description: role.description, permissions: role.permissions } : null}
        groups={groups}
      />
    </>
  );
}
