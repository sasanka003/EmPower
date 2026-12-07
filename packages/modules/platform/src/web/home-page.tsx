import { ShieldAlert } from "lucide-react";
import { requireOrgContext } from "@emlynk/auth/next";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { Alert, AlertDescription, AlertTitle } from "@emlynk/ui/ui/alert";
import { Card, CardDescription, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import type { RoutePageProps } from "@emlynk/core";
import { getCatalogue } from "../index";

/** The org's home: who you are here, and the modules this organization uses. */
export async function HomePage({ params, searchParams }: RoutePageProps) {
  const [{ org }, { denied }] = await Promise.all([params, searchParams]);
  const ctx = await requireOrgContext(org);
  const catalogue = await getCatalogue(ctx);
  const firstName = ctx.membership.fullName.split(" ")[0] || ctx.user.email;

  return (
    <>
      <PageHeader title={`Welcome, ${firstName}`} description={`${ctx.membership.roleName} at ${ctx.org.name}`} />
      {denied && (
        <Alert>
          <ShieldAlert />
          <AlertTitle>You don&apos;t have access to that page</AlertTitle>
          <AlertDescription>Ask an Admin of {ctx.org.name} to give your role the permission it needs.</AlertDescription>
        </Alert>
      )}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Modules">
        {catalogue.modules
          .filter((m) => m.tier === "optional")
          .map((m) => (
            <Card key={m.key}>
              <CardHeader>
                <CardTitle>{m.name}</CardTitle>
                <CardDescription>{m.description}</CardDescription>
              </CardHeader>
            </Card>
          ))}
      </section>
    </>
  );
}
