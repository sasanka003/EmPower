import "server-only";
import { AppError } from "@emlynk/core";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";

/**
 * Identity system code (service role). Creating sign-in accounts needs the
 * Auth admin API, which only the service role may call. Callers must have
 * authorized the request first (team.manage via a service, or an operator).
 */

/** The staff app's public origin, for links in emails. */
export function appOrigin(): string {
  const url = process.env.APP_URL;
  if (!url) throw new Error("APP_URL is not configured (e.g. http://app.localhost:3000).");
  return url.replace(/\/+$/, "");
}

/**
 * Finds the person's account, or creates one and emails an invitation.
 * Someone already using EMPOWER in another organization keeps their account
 * and password: the new organization simply appears in their list.
 */
export async function ensureInvitedUser(input: { email: string; fullName: string }): Promise<{ userId: string; existing: boolean }> {
  const service = createServiceClient();
  const existing = unwrap(await service.schema("identity").rpc("user_id_by_email", { p_email: input.email }));
  if (existing) return { userId: existing, existing: true };

  const { data, error } = await service.auth.admin.inviteUserByEmail(input.email, {
    data: { full_name: input.fullName },
    // The invite template links to {{ .RedirectTo }}/auth/confirm?token_hash=… (supabase/templates/invite.html).
    redirectTo: appOrigin(),
  });
  if (error || !data.user) throw AppError.internal("Couldn't send the invitation.", error);
  return { userId: data.user.id, existing: false };
}

/** The account id for an email address, if one exists. */
export async function findUserIdByEmail(email: string): Promise<string | null> {
  return unwrap(await createServiceClient().schema("identity").rpc("user_id_by_email", { p_email: email })) ?? null;
}

/**
 * Creates a confirmed account with the password the person just chose. Only
 * for flows that have already proved they control the email (a single-use
 * link sent to it, such as candidate-portal activation).
 */
export async function createUserWithPassword(input: { email: string; password: string; fullName: string }): Promise<string> {
  const { data, error } = await createServiceClient().auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.fullName, password_set: true },
  });
  if (error?.code === "email_exists") throw AppError.conflict("An account with this email already exists. Sign in instead.");
  if (error?.code === "weak_password") throw AppError.invalid("That password is too weak. Try a longer one.");
  if (error || !data.user) throw AppError.internal("Couldn't create the account.", error);
  return data.user.id;
}

/** For the console: makes someone the Owner of a new organization. */
export async function inviteOwner(input: { orgId: string; email: string; fullName: string }): Promise<{ existing: boolean }> {
  const { userId, existing } = await ensureInvitedUser(input);
  const service = createServiceClient().schema("identity");
  const owner = unwrap(await service.from("roles").select("id").eq("organization_id", input.orgId).eq("key", "owner").single());
  unwrap(
    await service.from("memberships").insert({
      organization_id: input.orgId,
      user_id: userId,
      role_id: owner.id,
      email: input.email,
      full_name: input.fullName,
      status: existing ? "active" : "invited",
    }),
  );
  return { existing };
}

/** For the console: the organization's members, Owner first. */
export async function listOrgMembersForConsole(orgId: string) {
  return unwrap(
    await createServiceClient()
      .schema("identity")
      .from("memberships")
      .select("id, email, full_name, status, created_at, role:roles!inner(key, name)")
      .eq("organization_id", orgId)
      .order("created_at")
      .limit(200),
  );
}
