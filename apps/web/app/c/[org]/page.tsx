import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@emlynk/ui/ui/skeleton";
import { requirePortalOrg } from "@emlynk/talent";
import { PortalHomePage } from "@emlynk/talent/web";
import { portalNav } from "@/lib/portal-nav";

export const metadata: Metadata = { title: "Candidate portal" };

export default function Page(props: PageProps<"/c/[org]">) {
  return (
    <Suspense fallback={<Skeleton className="h-40 w-full" />}>
      <Home {...props} />
    </Suspense>
  );
}

async function Home(props: PageProps<"/c/[org]">) {
  const { org } = await props.params;
  const { modules } = await requirePortalOrg(org);
  return <PortalHomePage {...props} links={portalNav(modules)} />;
}
