import "server-only";
import type { z } from "zod";
import { AppError, mutation, orgTag, type Mutation } from "@emlynk/core";
import { isOwner, requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import { getCatalogue } from "@emlynk/platform";
import {
  memberEditability,
  roleAssignability,
  roleKeyFromName,
  withImplied,
  type Actor,
  type changeRoleInput,
  type deleteRoleInput,
  type inviteInput,
  type roleInput,
  type setStatusInput,
  type transferOwnershipInput,
} from "../domain";
import { getMember, getRole } from "./queries";
import { ensureInvitedUser } from "./system";

const membersTag = (ctx: AuthContext) => orgTag(ctx.org.id, "identity", "members");
const rolesTag = (ctx: AuthContext) => orgTag(ctx.org.id, "identity", "roles");

function actor(ctx: AuthContext): Actor {
  return { isOwner: isOwner(ctx), userId: ctx.user.id, permissions: ctx.permissions };
}

function assertOk(check: { ok: true } | { ok: false; reason: string }) {
  if (!check.ok) throw AppError.forbidden(check.reason);
}

export async function inviteMember(ctx: AuthContext, input: z.output<typeof inviteInput>): Promise<Mutation<{ existing: boolean }>> {
  requirePermission(ctx, "identity.team.manage");
  const role = await getRole(ctx, input.roleId);
  if (!role) throw AppError.invalid("Choose a role.", { roleId: ["Choose a role."] });
  assertOk(roleAssignability(actor(ctx), role));

  const { userId, existing } = await ensureInvitedUser({ email: input.email, fullName: input.fullName });
  const { error } = await ctx.db.schema("identity").from("memberships").insert({
    organization_id: ctx.org.id,
    user_id: userId,
    role_id: role.id,
    email: input.email,
    full_name: input.fullName,
    invited_by: ctx.user.id,
    status: "invited",
  });
  if (error?.code === "23505") throw AppError.conflict(`${input.email} is already in ${ctx.org.name}.`);
  if (error) throw toAppError(error);

  await audit(ctx, { action: "identity.member_invited", entity: "membership", data: { email: input.email, role: role.key } });
  return mutation({ existing }, [membersTag(ctx)]);
}

export async function changeMemberRole(ctx: AuthContext, input: z.output<typeof changeRoleInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "identity.team.manage");
  const [member, role] = await Promise.all([getMember(ctx, input.membershipId), getRole(ctx, input.roleId)]);
  if (!member || !role) throw AppError.notFound();
  assertOk(memberEditability(actor(ctx), { userId: member.user_id, role: member.role }));
  assertOk(roleAssignability(actor(ctx), role));

  unwrap(await ctx.db.schema("identity").from("memberships").update({ role_id: role.id }).eq("id", member.id).eq("organization_id", ctx.org.id));
  await audit(ctx, { action: "identity.member_role_changed", entity: "membership", entityId: member.id, data: { from: member.role.key, to: role.key } });
  return mutation(null, [membersTag(ctx)]);
}

export async function setMemberStatus(ctx: AuthContext, input: z.output<typeof setStatusInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "identity.team.manage");
  const member = await getMember(ctx, input.membershipId);
  if (!member) throw AppError.notFound();
  assertOk(memberEditability(actor(ctx), { userId: member.user_id, role: member.role }));

  unwrap(await ctx.db.schema("identity").from("memberships").update({ status: input.status }).eq("id", member.id).eq("organization_id", ctx.org.id));
  await audit(ctx, { action: input.status === "disabled" ? "identity.member_deactivated" : "identity.member_reactivated", entity: "membership", entityId: member.id });
  return mutation(null, [membersTag(ctx)]);
}

export async function saveRole(ctx: AuthContext, input: z.output<typeof roleInput>): Promise<Mutation<{ id: string }>> {
  requirePermission(ctx, "identity.roles.manage");
  const catalogue = await getCatalogue(ctx);
  const permissions = withImplied(catalogue.permissions, input.permissions);
  if (permissions.some((p) => !ctx.permissions.has(p as never))) {
    throw AppError.forbidden("You can only give a role permissions you have yourself.");
  }

  const db = ctx.db.schema("identity").from("roles");
  if (input.id) {
    const existing = await getRole(ctx, input.id);
    if (!existing) throw AppError.notFound();
    if (existing.isSystem) throw AppError.forbidden("System roles can't be changed.");
    unwrap(await db.update({ name: input.name, description: input.description, permissions }).eq("id", input.id).eq("organization_id", ctx.org.id));
    await audit(ctx, { action: "identity.role_updated", entity: "role", entityId: input.id, data: { permissions } });
    return mutation({ id: input.id }, [rolesTag(ctx), membersTag(ctx)]);
  }

  const { data, error } = await db
    .insert({ organization_id: ctx.org.id, key: roleKeyFromName(input.name), name: input.name, description: input.description, permissions })
    .select("id")
    .single();
  if (error?.code === "23505") throw AppError.conflict("A role with a similar name already exists.");
  if (error) throw toAppError(error);
  await audit(ctx, { action: "identity.role_created", entity: "role", entityId: data.id, data: { permissions } });
  return mutation({ id: data.id }, [rolesTag(ctx)]);
}

export async function deleteRole(ctx: AuthContext, input: z.output<typeof deleteRoleInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "identity.roles.manage");
  const role = await getRole(ctx, input.id);
  if (!role) throw AppError.notFound();
  if (role.isSystem) throw AppError.forbidden("System roles can't be deleted.");

  const { error } = await ctx.db.schema("identity").from("roles").delete().eq("id", role.id).eq("organization_id", ctx.org.id);
  if (error?.code === "23503") throw AppError.invalid("Some people still have this role. Give them another role first.");
  if (error) throw toAppError(error);
  await audit(ctx, { action: "identity.role_deleted", entity: "role", entityId: role.id, data: { name: role.name } });
  return mutation(null, [rolesTag(ctx)]);
}

export async function transferOwnership(ctx: AuthContext, input: z.output<typeof transferOwnershipInput>): Promise<Mutation<null>> {
  if (!isOwner(ctx)) throw AppError.forbidden("Only the Owner can hand over ownership.");
  unwrap(await ctx.db.schema("identity").rpc("transfer_ownership", { p_org: ctx.org.id, p_to_membership: input.membershipId }));
  await audit(ctx, { action: "identity.ownership_transferred", entity: "membership", entityId: input.membershipId });
  return mutation(null, [membersTag(ctx)]);
}

/** After sign-in: pending invitations become active memberships. */
export async function acceptInvites(db: AuthContext["db"]): Promise<number> {
  return unwrap(await db.schema("identity").rpc("accept_invites"));
}
