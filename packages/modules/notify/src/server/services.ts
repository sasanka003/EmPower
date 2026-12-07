import "server-only";
import type { z } from "zod";
import { mutation, orgTag, type Mutation } from "@emlynk/core";
import type { AuthContext } from "@emlynk/auth";
import { unwrap } from "@emlynk/auth/server";
import type { markReadInput } from "../domain";

/** Marks the caller's own notifications read. RLS limits it to their rows. */
export async function markRead(ctx: AuthContext, input: z.output<typeof markReadInput>): Promise<Mutation<null>> {
  let query = ctx.db
    .schema("notify")
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("organization_id", ctx.org.id)
    .eq("recipient_id", ctx.user.id)
    .is("read_at", null);
  if (!input.all) {
    if (!input.ids.length) return mutation(null);
    query = query.in("id", input.ids);
  }
  unwrap(await query);
  return mutation(null, [orgTag(ctx.org.id, "notify", "inbox", ctx.user.id)]);
}
