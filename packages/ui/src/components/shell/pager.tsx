import Link from "next/link";
import { Button } from "../ui/button";

/**
 * Cursor pagination controls. Lists are keyset-paginated, so there is
 * "first page" and "next page", never page numbers.
 */
export function Pager({
  basePath,
  cursor,
  nextCursor,
  params = {},
}: {
  basePath: string;
  cursor?: string;
  nextCursor: string | null;
  /** Other query parameters to keep (a search, a filter). Empty values are dropped. */
  params?: Record<string, string | undefined>;
}) {
  if (!cursor && !nextCursor) return null;
  const href = (next?: string) => {
    const query = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])));
    if (next) query.set("cursor", next);
    const qs = query.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  return (
    <nav className="flex items-center justify-end gap-2" aria-label="Pages">
      {cursor && (
        <Button asChild variant="outline" size="sm">
          <Link href={href()}>First page</Link>
        </Button>
      )}
      {nextCursor && (
        <Button asChild variant="outline" size="sm">
          <Link href={href(nextCursor)}>Next page</Link>
        </Button>
      )}
    </nav>
  );
}
