import { z } from "zod";

/**
 * Keyset (cursor) pagination. Every list query in the platform goes through
 * this, so no page ever loads an unbounded table.
 *
 * The cursor is the sort key of the last row seen, base64url-encoded, so it
 * is opaque to clients and stable when rows are inserted.
 */
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 25;

export const pageInput = z.object({
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});
export type PageInput = z.input<typeof pageInput>;

export type Page<T> = { items: T[]; nextCursor: string | null };

export type CursorValue = { sort: string; id: string };

// btoa/atob + TextEncoder exist in browsers, Node and React Native (Hermes); Buffer doesn't.
function toBase64Url(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

export function encodeCursor(value: CursorValue): string {
  return toBase64Url(JSON.stringify([value.sort, value.id]));
}

export function decodeCursor(cursor: string | undefined): CursorValue | null {
  if (!cursor) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(cursor));
    if (Array.isArray(parsed) && parsed.length === 2 && typeof parsed[0] === "string" && typeof parsed[1] === "string") {
      return { sort: parsed[0], id: parsed[1] };
    }
  } catch {
    // fall through: a tampered cursor just restarts from the first page
  }
  return null;
}

/**
 * Builds a page from `limit + 1` fetched rows: the extra row only proves there
 * is a next page and is dropped.
 */
export function toPage<T>(rows: T[], limit: number, cursorOf: (row: T) => CursorValue): Page<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items.at(-1);
  return { items, nextCursor: hasMore && last ? encodeCursor(cursorOf(last)) : null };
}

/** A URL query as Next.js hands it to pages. */
export type SearchParams = Record<string, string | string[] | undefined>;

/** Props for a page component that a module exports for apps/web to mount. */
export type RoutePageProps<P extends Record<string, string> = { org: string }> = {
  params: Promise<P>;
  searchParams: Promise<SearchParams>;
};

export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Page input from a query string. Bad values fall back to the first page rather than erroring. */
export function pageFromSearch(sp: SearchParams): z.output<typeof pageInput> {
  const parsed = pageInput.safeParse({ cursor: firstParam(sp.cursor), limit: firstParam(sp.limit) });
  return parsed.success ? parsed.data : pageInput.parse({});
}
