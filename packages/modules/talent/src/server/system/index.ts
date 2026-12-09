import "server-only";
import { AppError, portalOrigin } from "@emlynk/core";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { emailButton, emailLayout, escapeHtml, paragraph, type EmailBrand } from "@emlynk/email";
import { createUserWithPassword, findUserIdByEmail } from "@emlynk/identity/system";
import { queueEmail } from "@emlynk/notify/system";
import { consumeAccessToken, getPublicOrg, issueAccessToken, peekAccessToken, type PublicOrg } from "@emlynk/platform/system";
import { ACTIVATION_DAYS, ACTIVATION_PURPOSE, fullName } from "../../domain";

export type { PublicOrg };

/**
 * Talent system code (service role). The candidate portal's visitors aren't
 * members of the organization, so what they may see is decided here, from a
 * single-use link or their own linked account, never from RLS on staff data.
 */

/** The organization behind a portal host, if it exists, is active and uses talent. */
export async function getPortalOrg(slug: string): Promise<PublicOrg | null> {
  const org = await getPublicOrg(slug);
  return org?.modules.includes("talent") ? org : null;
}

export function emailBrand(org: Pick<PublicOrg, "name" | "brand">): EmailBrand {
  return { name: org.name, logoOnDarkUrl: org.brand.logoOnDarkUrl, accent: org.brand.accent };
}

type CandidateRow = { id: string; organization_id: string; first_name: string; last_name: string; email: string; auth_user_id: string | null };
const CANDIDATE = "id, organization_id, first_name, last_name, email, auth_user_id";

async function candidateById(orgId: string, candidateId: string): Promise<CandidateRow | null> {
  return unwrap(
    await createServiceClient().schema("talent").from("candidates").select(CANDIDATE).eq("organization_id", orgId).eq("id", candidateId).maybeSingle(),
  );
}

/**
 * Emails the candidate a link to set up their portal account. Callers have
 * authorized the request (talent.candidates.manage, or an assessment invite).
 * `intro` is one line on why they're getting it, e.g. "You're invited to
 * take the Frontend assessment."
 */
export async function sendPortalInvite(input: { orgId: string; candidateId: string; invitedBy: string | null; intro?: string }): Promise<void> {
  const service = createServiceClient();
  const [org, candidate] = await Promise.all([
    service.schema("platform").from("organizations").select("slug").eq("id", input.orgId).single(),
    candidateById(input.orgId, input.candidateId),
  ]);
  const slug = unwrap(org).slug;
  const publicOrg = await getPortalOrg(slug);
  if (!candidate || !publicOrg) throw AppError.notFound();

  const origin = portalOrigin(slug);
  const brand = emailBrand(publicOrg);
  let href: string;
  let action: string;
  if (candidate.auth_user_id) {
    // Already set up: just point them at the portal.
    href = `${origin}/login`;
    action = "Sign in";
  } else {
    const token = await issueAccessToken({
      orgId: input.orgId,
      purpose: ACTIVATION_PURPOSE,
      subjectId: candidate.id,
      ttlDays: ACTIVATION_DAYS,
      createdBy: input.invitedBy,
    });
    href = `${origin}/activate/${token}`;
    action = "Set up your account";
  }

  const name = candidate.first_name;
  const intro = input.intro ?? `${publicOrg.name} has invited you to their candidate portal.`;
  const lines = [
    `Hi ${name},`,
    intro,
    candidate.auth_user_id
      ? "Sign in with the email and password you already use."
      : `Use the button below to choose a password. The link works once and expires in ${ACTIVATION_DAYS} days.`,
  ];
  await queueEmail({
    orgId: input.orgId,
    to: candidate.email,
    subject: candidate.auth_user_id ? `${publicOrg.name}: something new for you` : `Set up your ${publicOrg.name} candidate account`,
    html: emailLayout(brand, {
      title: candidate.auth_user_id ? "Something new for you" : "Set up your candidate account",
      bodyHtml: `${lines.map(paragraph).join("")}<p style="margin:20px 0">${emailButton(brand, href, action)}</p>${paragraph(
        "If the button doesn't work, copy this link into your browser:",
      )}<p style="font-size:13px;word-break:break-all;color:#6b7280">${escapeHtml(href)}</p>`,
      footer: publicOrg.brand.emailFooter,
    }),
    text: `${lines.join("\n\n")}\n\n${action}: ${href}\n`,
  });

  if (!candidate.auth_user_id) {
    unwrap(
      await service
        .schema("talent")
        .from("candidates")
        .update({ portal_invited_at: new Date().toISOString() })
        .eq("id", candidate.id)
        .eq("organization_id", input.orgId),
    );
  }
}

/**
 * Name and email for a message to the candidate, for other modules' background
 * jobs (they have no staff context). Callers have a record that names the
 * candidate in this organization; never pass an id from a browser.
 */
export async function candidateContact(orgId: string, candidateId: string): Promise<{ firstName: string; lastName: string; email: string } | null> {
  const row = await candidateById(orgId, candidateId);
  return row ? { firstName: row.first_name, lastName: row.last_name, email: row.email } : null;
}

export type Activation = {
  candidate: { id: string; firstName: string; lastName: string; email: string };
  /** The email already has an account (staff elsewhere, or a candidate of another org): sign in to link it. */
  hasAccount: boolean;
};

/** What an activation link is for, without using it up. Null when invalid, used or expired. */
export async function readActivation(orgId: string, token: string): Promise<Activation | null> {
  const link = await peekAccessToken(token, ACTIVATION_PURPOSE);
  if (!link || link.orgId !== orgId) return null;
  const candidate = await candidateById(orgId, link.subjectId);
  if (!candidate || candidate.auth_user_id) return null;
  return {
    candidate: { id: candidate.id, firstName: candidate.first_name, lastName: candidate.last_name, email: candidate.email },
    hasAccount: Boolean(await findUserIdByEmail(candidate.email)),
  };
}

/**
 * Uses up an activation link and links the candidate to an account: a new one
 * with `password`, or (when `existingUserId` is given, after the person signed
 * in with that email) their existing one. Returns the candidate's email.
 */
export async function activate(input: { orgId: string; token: string; password?: string; existingUserId?: string }): Promise<{ email: string }> {
  const expired = () => AppError.invalid("This link has expired or was already used. Ask for a new invitation.");
  // Check the link first and use it up last, so a rejected password doesn't burn it.
  const link = await peekAccessToken(input.token, ACTIVATION_PURPOSE);
  if (!link || link.orgId !== input.orgId) throw expired();
  const candidate = await candidateById(input.orgId, link.subjectId);
  if (!candidate) throw AppError.notFound();
  if (candidate.auth_user_id) return { email: candidate.email };

  let userId: string;
  if (input.existingUserId) {
    const owner = await findUserIdByEmail(candidate.email);
    if (owner !== input.existingUserId) throw AppError.forbidden("Sign in with the email address the invitation was sent to.");
    userId = input.existingUserId;
  } else {
    if (!input.password) throw AppError.invalid("Choose a password.");
    userId = await createUserWithPassword({ email: candidate.email, password: input.password, fullName: fullName({ firstName: candidate.first_name, lastName: candidate.last_name }) });
  }

  if (!(await consumeAccessToken(input.token, ACTIVATION_PURPOSE))) throw expired();
  unwrap(
    await createServiceClient()
      .schema("talent")
      .from("candidates")
      .update({ auth_user_id: userId })
      .eq("id", candidate.id)
      .eq("organization_id", input.orgId)
      .is("auth_user_id", null),
  );
  return { email: candidate.email };
}

/**
 * A link into the candidate portal for another module's email (a template's
 * {{portal_link}}): sign-in for a candidate with an account, otherwise a
 * one-time set-up link (and the candidate counts as invited).
 */
export async function portalLinkFor(input: { orgId: string; candidateId: string; createdBy: string | null }): Promise<string | null> {
  const service = createServiceClient();
  const [org, candidate] = await Promise.all([
    service.schema("platform").from("organizations").select("slug").eq("id", input.orgId).single(),
    candidateById(input.orgId, input.candidateId),
  ]);
  if (!candidate) return null;
  const origin = portalOrigin(unwrap(org).slug);
  if (candidate.auth_user_id) return `${origin}/login`;
  const token = await issueAccessToken({ orgId: input.orgId, purpose: ACTIVATION_PURPOSE, subjectId: candidate.id, ttlDays: ACTIVATION_DAYS, createdBy: input.createdBy });
  unwrap(
    await service.schema("talent").from("candidates").update({ portal_invited_at: new Date().toISOString() }).eq("id", candidate.id).eq("organization_id", input.orgId),
  );
  return `${origin}/activate/${token}`;
}

/** Candidates' names by id, for lists another module has already authorized (an interviewer's own interviews). */
export async function candidateNames(orgId: string, candidateIds: readonly string[]): Promise<Map<string, { firstName: string; lastName: string }>> {
  const ids = [...new Set(candidateIds)];
  if (!ids.length) return new Map();
  const rows = unwrap(await createServiceClient().schema("talent").from("candidates").select("id, first_name, last_name").eq("organization_id", orgId).in("id", ids));
  return new Map(rows.map((r) => [r.id, { firstName: r.first_name, lastName: r.last_name }]));
}
