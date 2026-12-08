import { notFound } from "next/navigation";
import { uuidSchema } from "@emlynk/core";
import { listOrgMembersForConsole } from "@emlynk/identity/system";
import { getOrganization, listKitImports, listStarterKits, loadCatalogue } from "@emlynk/platform/system";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { StatusBadge } from "@emlynk/ui/shell/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@emlynk/ui/ui/table";
import { InviteOwnerForm } from "@/components/invite-owner-form";
import { ModuleToggles } from "@/components/module-toggles";
import { ApplyKitButton } from "@/components/starter-kits";
import { StatusToggle } from "@/components/status-toggle";
import { requireOperator } from "@/lib/operator";

export default async function OrganizationPage({ params }: PageProps<"/orgs/[id]">) {
  await requireOperator();
  const id = uuidSchema.safeParse((await params).id);
  if (!id.success) notFound();

  const [org, catalogue, members, kits, imports] = await Promise.all([
    getOrganization(id.data),
    loadCatalogue(),
    listOrgMembersForConsole(id.data),
    listStarterKits(),
    listKitImports(id.data),
  ]);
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
          <CardTitle>Starter kits</CardTitle>
          <CardDescription>Ready-made roles, assessments and templates. Each switched-on module imports its part; nothing already there is changed.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6">
          {kits.length === 0 ? (
            <p className="text-sm text-muted-foreground">No kits loaded. Load one with pnpm kit:load.</p>
          ) : (
            <ul className="grid gap-3">
              {kits.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted px-4 py-3">
                  <div className="grid gap-0.5">
                    <span className="font-medium">{k.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {k.sections.join(", ") || "Empty"} · {k.fileCount} files
                    </span>
                  </div>
                  <ApplyKitButton orgId={org.id} kitId={k.id} kitName={k.name} applied={imports.some((i) => i.kitId === k.id)} />
                </li>
              ))}
            </ul>
          )}
          {imports.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kit</TableHead>
                  <TableHead>Module</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {imports.map((i) => (
                  <TableRow key={`${i.kitId}-${i.module}`}>
                    <TableCell>{i.kitName}</TableCell>
                    <TableCell>{i.module}</TableCell>
                    <TableCell>
                      <StatusBadge
                        role={i.status === "done" ? "success" : i.status === "failed" ? "danger" : "progress"}
                        label={i.status === "done" ? "Imported" : i.status === "failed" ? "Failed" : "Importing"}
                      />
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {i.status === "failed"
                        ? i.error
                        : i.status === "done"
                          ? [`${i.summary.added ?? 0} added, ${i.summary.skipped ?? 0} already there or skipped`, ...(i.summary.problems ?? [])].join(". ")
                          : "Waiting for the worker"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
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
