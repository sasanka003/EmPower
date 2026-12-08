import "server-only";
import type { z } from "zod";
import { AppError, mutation, orgTag, type Mutation } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import type { CandidateSource, candidateInput, candidateRef, updateCandidateInput } from "../domain";
import { getCandidate } from "./queries";
import { sendPortalInvite } from "./system";

/** Use cases. Each authorizes itself, so it is safe from any transport (action, API, job). */

export const candidatesTag = (orgId: string) => orgTag(orgId, "talent", "candidates");
const candidateTag = (orgId: string, id: string) => orgTag(orgId, "talent", "candidates", id);

type Input = z.output<typeof candidateInput>;

export async function createCandidate(ctx: AuthContext, input: Input): Promise<Mutation<{ id: string }>> {
  requirePermission(ctx, "talent.candidates.manage");
  const { data, error } = await ctx.db
    .schema("talent")
    .from("candidates")
    .insert({
      organization_id: ctx.org.id,
      first_name: input.firstName,
      last_name: input.lastName,
      email: input.email,
      phone: input.phone,
      source: "manual",
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error?.code === "23505") throw AppError.invalid(`${input.email} is already a candidate.`, { email: ["Already a candidate."] });
  if (error) throw toAppError(error);
  await audit(ctx, { action: "talent.candidate_created", entity: "candidate", entityId: data.id, data: { source: "manual" } });
  return mutation({ id: data.id }, [candidatesTag(ctx.org.id)]);
}

export async function updateCandidate(ctx: AuthContext, input: z.output<typeof updateCandidateInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "talent.candidates.manage");
  const current = await getCandidate(ctx, input.candidateId);
  if (!current) throw AppError.notFound();
  // Their sign-in email is the account's; changing it here would split the two.
  if (current.portal === "active" && input.email !== current.email) {
    throw AppError.invalid("This candidate has a portal account, so their email can't be changed here.", { email: ["Linked to their account."] });
  }
  const { error } = await ctx.db
    .schema("talent")
    .from("candidates")
    .update({ first_name: input.firstName, last_name: input.lastName, email: input.email, phone: input.phone })
    .eq("organization_id", ctx.org.id)
    .eq("id", input.candidateId);
  if (error?.code === "23505") throw AppError.invalid(`${input.email} is already a candidate.`, { email: ["Already a candidate."] });
  if (error) throw toAppError(error);
  await audit(ctx, { action: "talent.candidate_updated", entity: "candidate", entityId: input.candidateId });
  return mutation(null, [candidatesTag(ctx.org.id), candidateTag(ctx.org.id, input.candidateId)]);
}

/**
 * Emails the candidate a link to set up (or sign in to) the candidate portal.
 * Other modules pass `intro`, one line on why: "You're invited to take …".
 */
export async function inviteToPortal(
  ctx: AuthContext,
  input: z.output<typeof candidateRef>,
  options: { intro?: string } = {},
): Promise<Mutation<null>> {
  requirePermission(ctx, "talent.candidates.manage");
  const candidate = await getCandidate(ctx, input.candidateId);
  if (!candidate) throw AppError.notFound();
  await sendPortalInvite({ orgId: ctx.org.id, candidateId: candidate.id, invitedBy: ctx.user.id, intro: options.intro });
  await audit(ctx, { action: "talent.portal_invited", entity: "candidate", entityId: candidate.id });
  return mutation(null, [candidatesTag(ctx.org.id), candidateTag(ctx.org.id, candidate.id)]);
}

/**
 * For other modules (assessments, hiring): the candidate with this email,
 * added if they're new. Needs talent.candidates.manage, like adding by hand.
 */
export async function ensureCandidate(
  ctx: AuthContext,
  input: Input & { source: CandidateSource },
): Promise<{ id: string; created: boolean }> {
  requirePermission(ctx, "talent.candidates.manage");
  const existing = unwrap(
    await ctx.db.schema("talent").from("candidates").select("id").eq("organization_id", ctx.org.id).eq("email", input.email).maybeSingle(),
  );
  if (existing) return { id: existing.id, created: false };
  const { data, error } = await ctx.db
    .schema("talent")
    .from("candidates")
    .insert({
      organization_id: ctx.org.id,
      first_name: input.firstName,
      last_name: input.lastName,
      email: input.email,
      phone: input.phone,
      source: input.source,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error?.code === "23505") return ensureCandidate(ctx, input); // added concurrently
  if (error) throw toAppError(error);
  await audit(ctx, { action: "talent.candidate_created", entity: "candidate", entityId: data.id, data: { source: input.source } });
  return { id: data.id, created: true };
}
