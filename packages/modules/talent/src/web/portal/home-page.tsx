import Link from "next/link";
import { ChevronRight, Inbox } from "lucide-react";
import type { RoutePageProps } from "@emlynk/core";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { requirePortalCandidate } from "../../server/portal";
import type { PortalNavLink } from "./portal-shell";

/**
 * The portal's front page: a greeting and one card per area the
 * organization's modules offer candidates (assessments, documents, …).
 */
export async function PortalHomePage({ params, links }: RoutePageProps & { links: PortalNavLink[] }) {
  const { org: slug } = await params;
  const { candidate, org } = await requirePortalCandidate(slug);

  return (
    <div className="grid gap-8">
      <div className="grid gap-2">
        <h1 className="font-heading text-3xl font-bold text-white">Hi {candidate.firstName}</h1>
        <p className="text-brand-muted">This is your space at {org.name}. Everything they&rsquo;ve shared with you is here.</p>
      </div>
      {links.length === 0 ? (
        <EmptyState icon={Inbox} title="Nothing here yet" description={`When ${org.name} sends you something to do, it appears here and in your email.`} />
      ) : (
        <ul className="grid gap-3">
          {links.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="flex items-center justify-between rounded-xl border border-brand-border bg-white/5 px-5 py-4 font-medium transition-colors hover:bg-white/10"
              >
                {l.label}
                <ChevronRight className="size-4 text-brand-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
