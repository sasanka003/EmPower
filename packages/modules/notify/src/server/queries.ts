import "server-only";
import { decodeCursor, toPage, type Page } from "@emlynk/core";
import type { AuthContext } from "@emlynk/auth";
import { toAppError, unwrap } from "@emlynk/auth/server";

export type Notification = { id: string; kind: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string };

export async function listMyNotifications(ctx: AuthContext, input: { cursor?: string; limit: number }): Promise<Page<Notification>> {
  let query = ctx.db
    .schema("notify")
    .from("notifications")
    .select("id, kind, title, body, link, read_at, created_at")
    .eq("organization_id", ctx.org.id)
    .eq("recipient_id", ctx.user.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  const after = decodeCursor(input.cursor);
  if (after) query = query.or(`created_at.lt.${after.sort},and(created_at.eq.${after.sort},id.lt.${after.id})`);
  const rows = unwrap(await query).map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, link: n.link, readAt: n.read_at, createdAt: n.created_at }));
  return toPage(rows, input.limit, (n) => ({ sort: n.createdAt, id: n.id }));
}

/** Uses the partial index on unread rows; a count, not a fetch. */
export async function unreadCount(ctx: AuthContext): Promise<number> {
  const { count, error } = await ctx.db
    .schema("notify")
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", ctx.org.id)
    .eq("recipient_id", ctx.user.id)
    .is("read_at", null);
  if (error) throw toAppError(error);
  return count ?? 0;
}
