import Link from "next/link";
import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@emlynk/ui/ui/button";
import { Toaster } from "@emlynk/ui/ui/sonner";
import type { PublicOrg } from "../../server/system";
import { portalSignOut } from "../portal-actions";

export type PortalNavLink = { label: string; href: string };

/**
 * The candidate portal's frame, in the organization's own brand: its logo
 * (or name) in the header, and "Powered by EMPOWER" in the footer.
 */
export function PortalShell({
  org,
  nav = [],
  signedIn = false,
  children,
}: {
  org: Pick<PublicOrg, "name" | "brand">;
  nav?: PortalNavLink[];
  signedIn?: boolean;
  children: ReactNode;
}) {
  const logo = org.brand.logoOnDarkUrl;
  return (
    <div className="dark flex min-h-svh flex-col bg-brand-bg text-brand-text">
      <header className="border-b border-brand-border">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-6 px-4">
          <Link href="/" className="shrink-0" aria-label={`${org.name} candidate portal`}>
            {logo ? (
              // An organization's own logo, on any https host: next/image would need each host allow-listed.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt={org.name} className="h-8 w-auto max-w-[160px] object-contain" />
            ) : (
              <span className="font-heading text-lg font-semibold">{org.name}</span>
            )}
          </Link>
          {signedIn && (
            <nav aria-label="Portal" className="flex flex-1 items-center gap-4 overflow-x-auto text-sm">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} className="whitespace-nowrap text-brand-muted hover:text-brand-text">
                  {n.label}
                </Link>
              ))}
            </nav>
          )}
          {signedIn && (
            <form action={portalSignOut} className="ml-auto">
              <Button type="submit" variant="ghost" size="sm" aria-label="Sign out">
                <LogOut aria-hidden />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </form>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">{children}</main>
      <footer className="border-t border-brand-border py-6 text-center text-xs text-brand-muted">Powered by EMPOWER</footer>
      <Toaster theme="dark" richColors position="top-center" />
    </div>
  );
}
