import { notFound } from "next/navigation";
import { uuidSchema } from "@emlynk/core";
import { listOrgMembersForConsole } from "@emlynk/identity/system";
import { getOrganization, loadCatalogue } from "@emlynk/platform/system";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { InviteOwnerForm } from "@/components/invite-owner-form";
import { ModuleToggles } from "@/components/module-toggles";
import { StatusToggle } from "@/components/status-toggle";
import { requireOperator } from "@/lib/operator";

export default async function OrganizationPage({ params }: PageProps<"/orgs/[id]">) {
  await requireOperator();
  const id = uuidSchema.safeParse((await params).id);
  if (!id.success) notFound();

  const [org, catalogue, members] = await Promise.all([getOrganization(id.data), loadCatalogue(), listOrgMembersForConsole(id.data)]);
  const enabled = new Set(org.modules.filter((m) => m.enabled).map((m) => m.module_key));
  const hasOwner = members.some((m) => m.role.key === "owner");

  return (
    <>
      <PageHeader
        title={org.name}
        description={`/${org.slug} · ${org.country} · ${org.time_zone}`}
        actions={<StatusToggle orgId={org.id} status={org.status as "active" | "suspended"} />}
      />

      <Card>
        <CardHeader>
          <CardTitle>Modules</CardTitle>
          <CardDescription>Core modules are always on. A module needs the modules it depends on.</CardDescription>
        </CardHeader>
        <CardContent>
          <ModuleToggles
            orgId={org.id}
            modules={catalogue.modules.map((m) => ({ key: m.key, name: m.name, description: m.description, kernel: m.tier === "kernel", dependsOn: m.dependsOn, enabled: m.tier === "kernel" || enabled.has(m.key) }))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>People</CardTitle>
          <CardDescription>The Owner manages everyone else from inside EMPOWER.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6">
          {members.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">{m.full_name}</TableCell>
                    <TableCell className="text-muted-foreground">{m.email}</TableCell>
                    <TableCell>{m.role.name}</TableCell>
                    <TableCell>
                      <StatusBadge role={m.status === "active" ? "success" : m.status === "invited" ? "info" : "muted"} label={m.status[0]!.toUpperCase() + m.status.slice(1)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {!hasOwner && <InviteOwnerForm orgId={org.id} />}
        </CardContent>
      </Card>
    </>
  );
}
