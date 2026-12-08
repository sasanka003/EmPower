import { Suspense } from "react";
import { resolvePortal } from "@emlynk/talent";
import { PortalShell } from "@emlynk/talent/web";
import { portalNav } from "@/lib/portal-nav";

/**
 * Candidate portal, reached as <org>.<PORTAL_HOST_SUFFIX> (or a custom domain);
 * proxy.ts rewrites those hosts to /c/<org>. Unknown, suspended, or
 * talent-less organizations get the not-found page.
 */
export default function PortalLayout({ children, params }: LayoutProps<"/c/[org]">) {
  return (
    <Suspense fallback={<div className="dark min-h-svh bg-brand-bg" aria-busy />}>
      <Frame params={params}>{children}</Frame>
    </Suspense>
  );
}

async function Frame({ children, params }: Pick<LayoutProps<"/c/[org]">, "children" | "params">) {
  const { org: slug } = await params;
  const resolved = await resolvePortal(slug);
  const org = resolved.status === "ok" ? resolved.context.org : resolved.org;
  return (
    <PortalShell org={org} nav={portalNav(org.modules)} signedIn={resolved.status === "ok"}>
      {children}
    </PortalShell>
  );
}
