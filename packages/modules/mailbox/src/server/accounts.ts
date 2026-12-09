import "server-only";
import type { z } from "zod";
import { AppError, mutation, orgTag, type Mutation } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import type { accountInput, accountRef, accountToggle, ProviderKey } from "../domain";
import { queueSync } from "./system";

export const accountsTag = (orgId: string) => orgTag(orgId, "mailbox", "accounts");

export type Account = { id: string; provider: ProviderKey; address: string; enabled: boolean; sendPerMinute: number; lastSyncedAt: string | null; syncError: string | null };

export async function listAccounts(ctx: AuthContext): Promise<Account[]> {
  const rows = unwrap(
    await ctx.db
      .schema("mailbox")
      .from("accounts")
      .select("id, provider, address, enabled, send_per_minute, last_synced_at, sync_error")
      .eq("organization_id", ctx.org.id)
      .order("address")
      .limit(20),
  );
  return rows.map((r) => ({
    id: r.id,
    provider: r.provider as ProviderKey,
    address: r.address,
    enabled: r.enabled,
    sendPerMinute: r.send_per_minute,
    lastSyncedAt: r.last_synced_at,
    syncError: r.sync_error,
  }));
}

export async function addAccount(ctx: AuthContext, input: z.output<typeof accountInput>): Promise<Mutation<{ id: string }>> {
  requirePermission(ctx, "mailbox.settings.manage");
  const { data, error } = await ctx.db
    .schema("mailbox")
    .from("accounts")
    .insert({ organization_id: ctx.org.id, provider: input.provider, address: input.address, send_per_minute: input.sendPerMinute, created_by: ctx.user.id })
    .select("id")
    .single();
  if (error) throw error.code === "23505" ? AppError.conflict("That mailbox is already connected.") : toAppError(error);
  await queueSync(data.id, ctx.org.id);
  await audit(ctx, { action: "mailbox.account_added", entity: "mailbox_account", entityId: data.id, data: { provider: input.provider } });
  return mutation({ id: data.id }, [accountsTag(ctx.org.id)]);
}

export async function setAccountEnabled(ctx: AuthContext, input: z.output<typeof accountToggle>): Promise<Mutation<null>> {
  requirePermission(ctx, "mailbox.settings.manage");
  const rows = unwrap(await ctx.db.schema("mailbox").from("accounts").update({ enabled: input.enabled }).eq("organization_id", ctx.org.id).eq("id", input.accountId).select("id"));
  if (!rows.length) throw AppError.notFound();
  await audit(ctx, { action: input.enabled ? "mailbox.account_enabled" : "mailbox.account_paused", entity: "mailbox_account", entityId: input.accountId });
  return mutation(null, [accountsTag(ctx.org.id)]);
}

/** Asks the worker to sync a mailbox now, instead of at the next five-minute mark. */
export async function syncNow(ctx: AuthContext, input: z.output<typeof accountRef>): Promise<Mutation<null>> {
  requirePermission(ctx, "mailbox.messages.screen");
  const row = unwrap(await ctx.db.schema("mailbox").from("accounts").select("id, enabled").eq("organization_id", ctx.org.id).eq("id", input.accountId).maybeSingle());
  if (!row) throw AppError.notFound();
  if (!row.enabled) throw AppError.invalid("This mailbox is paused. Turn it on in Mailbox settings first.");
  await queueSync(row.id, ctx.org.id);
  return mutation(null, [accountsTag(ctx.org.id)]);
}
