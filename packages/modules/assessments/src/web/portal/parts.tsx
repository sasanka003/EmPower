import Link from "next/link";
import { Skeleton } from "@emlynk/ui/ui/skeleton";
import { brandButtonOutline } from "@emlynk/ui/shell/brand-classes";

/** Small pieces shared by the portal's assessment pages. */

export function PortalPager({ basePath, cursor, nextCursor }: { basePath: string; cursor?: string; nextCursor: string | null }) {
  if (!cursor && !nextCursor) return null;
  return (
    <nav className="flex justify-end gap-2" aria-label="Pages">
      {cursor && (
        <Link href={basePath} className={brandButtonOutline}>
          First page
        </Link>
      )}
      {nextCursor && (
        <Link href={`${basePath}?cursor=${encodeURIComponent(nextCursor)}`} className={brandButtonOutline}>
          Next page
        </Link>
      )}
    </nav>
  );
}

/** Shaped like an assessment page: title, facts, two panels. */
export function PortalAssessmentSkeleton() {
  return (
    <div className="grid gap-6" aria-busy>
      <Skeleton className="h-10 w-2/3 bg-brand-surface" />
      <Skeleton className="h-5 w-1/2 bg-brand-surface" />
      <Skeleton className="h-48 w-full bg-brand-surface" />
      <Skeleton className="h-40 w-full bg-brand-surface" />
    </div>
  );
}

export function PortalListSkeleton() {
  return (
    <div className="grid gap-3" aria-busy>
      <Skeleton className="mb-3 h-10 w-1/2 bg-brand-surface" />
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-[72px] w-full bg-brand-surface" />
      ))}
    </div>
  );
}
