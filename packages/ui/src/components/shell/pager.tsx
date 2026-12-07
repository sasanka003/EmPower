import Link from "next/link";
import { Button } from "../ui/button";

/**
 * Cursor pagination controls. Lists are keyset-paginated, so there is
 * "first page" and "next page", never page numbers.
 */
export function Pager({ basePath, cursor, nextCursor }: { basePath: string; cursor?: string; nextCursor: string | null }) {
  if (!cursor && !nextCursor) return null;
  return (
    <nav className="flex items-center justify-end gap-2" aria-label="Pages">
      {cursor && (
        <Button asChild variant="outline" size="sm">
          <Link href={basePath}>First page</Link>
        </Button>
      )}
      {nextCursor && (
        <Button asChild variant="outline" size="sm">
          <Link href={`${basePath}?cursor=${encodeURIComponent(nextCursor)}`}>Next page</Link>
        </Button>
      )}
    </nav>
  );
}
