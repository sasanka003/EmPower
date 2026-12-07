import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, ChevronRight } from "lucide-react";
import { getDb, requireSessionUser } from "@emlynk/auth/next";
import { unwrap } from "@emlynk/auth/server";
import { AuthShell } from "@emlynk/ui/shell/auth-shell";
import { Button } from "@emlynk/ui/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { signOut } from "./(auth)/actions";
import { AuthFormSkeleton } from "@emlynk/ui/shell/auth-form";

/** After sign-in: straight into the only organization, or a choice between several. */
async function OrgPicker() {
  const user = await requireSessionUser();
  const db = await getDb();
  const orgs = unwrap(await db.schema("identity").rpc("my_orgs"));
  if (orgs.length === 1) redirect(`/${orgs[0]!.slug}`);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-xl">{orgs.length ? "Choose an organization" : "No organizations yet"}</CardTitle>
        <CardDescription>
          {orgs.length
            ? `Signed in as ${user.email}.`
            : `${user.email} isn't a member of any organization. Ask your Admin for an invite.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2">
        {orgs.map((org) => (
          <Link
            key={org.id}
            href={`/${org.slug}`}
            className="flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors hover:bg-muted"
          >
            <Building2 className="size-4 text-muted-foreground" />
            <span className="grid flex-1">
              <span className="font-medium">{org.name}</span>
              <span className="text-xs text-muted-foreground">{org.role_name}</span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground" />
          </Link>
        ))}
        <form action={signOut} className="pt-2">
          <Button type="submit" variant="ghost" className="w-full">
            Sign out
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function Home() {
  return (
    <AuthShell footer="EMPOWER by EMLYNK">
      <Suspense fallback={<AuthFormSkeleton />}>
        <OrgPicker />
      </Suspense>
    </AuthShell>
  );
}
