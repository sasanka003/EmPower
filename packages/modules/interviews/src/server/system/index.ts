import "server-only";
import { unwrap } from "@emlynk/auth/server";
import { getStepRef } from "@emlynk/hiring";
import { notifyPeople } from "@emlynk/notify/system";
import { consumeAccessToken, getPublicOrg, peekAccessToken, revokeAccessTokens, type PublicOrg } from "@emlynk/platform/system";
import { candidateContact } from "@emlynk/talent";
import { formatSlot, PICK_PURPOSE } from "../../domain";
import { sendCalendarEmail, sendPickLink } from "./emails";
import { db, interviewById, INTERVIEW_COLUMNS, publishUpdate, toInterview, type Interview } from "./rows";

export { sendCalendarEmail, sendPickLink } from "./emails";
export { interviewById, publishUpdate, type Interview } from "./rows";

/** Opens an interview for an application entering an interview step (once), and sends the pick-a-time link. */
export async function startInterview(input: {
  orgId: string;
  applicationId: string;
  candidateId: string;
  jobId: string;
  stepId: string;
  emailTemplateId: string | null;
  sendEmail: boolean;
  actorId: string | null;
}): Promise<void> {
  const existing = unwrap(
    await db()
      .from("interviews")
      .select("id")
      .eq("organization_id", input.orgId)
      .eq("application_id", input.applicationId)
      .eq("step_id", input.stepId)
      .in("status", ["awaiting_selection", "scheduled"])
      .maybeSingle(),
  );
  if (existing) return; // a redelivery, or moved back into the step with an interview still open
  const { data, error } = await db()
    .from("interviews")
    .insert({
      organization_id: input.orgId,
      application_id: input.applicationId,
      candidate_id: input.candidateId,
      job_id: input.jobId,
      step_id: input.stepId,
      created_by: input.actorId,
    })
    .select(INTERVIEW_COLUMNS)
    .single();
  if (error?.code === "23505") return;
  if (error) throw error;
  const interview = toInterview(data);
  if (input.sendEmail) await sendPickLink(interview, { emailTemplateId: input.emailTemplateId, actorId: input.actorId });
  await publishUpdate(input.orgId, input.applicationId, input.sendEmail ? "Interview link sent" : "Interview opened (no email sent)");
}

export type PickSlot = { id: string; label: string; mode: string; place: string };
export type PickPage = { org: PublicOrg; firstName: string; interview: Interview; slots: PickSlot[]; when: string | null };

/** What the candidate's pick-a-time page shows, if the link is valid for this portal. */
export async function readPick(slug: string, token: string): Promise<PickPage | null> {
  const [org, link] = await Promise.all([getPublicOrg(slug), peekAccessToken(token, PICK_PURPOSE)]);
  if (!org || !link || link.orgId !== org.id) return null;
  const interview = await interviewById(link.subjectId);
  if (!interview || interview.orgId !== org.id || interview.status === "cancelled") return null;
  const candidate = await candidateContact(org.id, interview.candidateId);
  if (!candidate) return null;
  let slots: PickSlot[] = [];
  if (interview.status === "awaiting_selection") {
    let query = db()
      .from("slots")
      .select("id, starts_at, ends_at, mode, location, step_id")
      .eq("organization_id", org.id)
      .eq("job_id", interview.jobId)
      .eq("status", "open")
      .gt("starts_at", new Date(Date.now() + 60 * 60_000).toISOString())
      .order("starts_at")
      .limit(60);
    query = interview.stepId ? query.or(`step_id.is.null,step_id.eq.${interview.stepId}`) : query.is("step_id", null);
    slots = unwrap(await query).map((s) => ({ id: s.id, label: formatSlot(s.starts_at, s.ends_at, org), mode: s.mode, place: s.mode === "online" ? "Online" : s.location }));
  }
  return {
    org,
    firstName: candidate.firstName,
    interview,
    slots,
    when: interview.startsAt && interview.endsAt ? formatSlot(interview.startsAt, interview.endsAt, org) : null,
  };
}

/** Books the chosen slot with the candidate's link, then uses the link up and sends the invitation. */
export async function bookWithLink(slug: string, token: string, slotId: string): Promise<{ ok: true; when: string } | { ok: false; error: string }> {
  const page = await readPick(slug, token);
  if (!page) return { ok: false, error: "This link has expired or was replaced. Ask the team for a new one." };
  if (page.interview.status !== "awaiting_selection") return { ok: false, error: "Your interview already has a time." };
  const { error } = await db().rpc("book_slot", { p_interview_id: page.interview.id, p_slot_id: slotId });
  if (error) return { ok: false, error: error.code === "23505" ? "Someone else just took that time. Choose another." : "That time isn't available. Choose another." };
  await consumeAccessToken(token, PICK_PURPOSE);
  const booked = (await interviewById(page.interview.id))!;
  await sendCalendarEmail(booked, "REQUEST");
  const when = formatSlot(booked.startsAt!, booked.endsAt!, page.org);
  const panel = unwrap(await db().from("panel").select("user_id").eq("interview_id", booked.id)).map((p) => p.user_id);
  await notifyPeople({ orgId: booked.orgId, recipientIds: panel, kind: "interviews.booked", title: "Interview booked", body: when, link: "interviews" });
  await publishUpdate(booked.orgId, booked.applicationId, `Interview booked for ${when}`);
  return { ok: true, when };
}

/** The step's email template, for re-sending a link from the staff side. */
export async function stepTemplateId(orgId: string, stepId: string | null): Promise<string | null> {
  if (!stepId) return null;
  return (await getStepRef(orgId, stepId))?.email_template_id ?? null;
}

/** Stops a cancelled interview's pick-a-time links working. */
export async function revokePickLinks(orgId: string, interviewId: string): Promise<void> {
  await revokeAccessTokens({ orgId, purpose: PICK_PURPOSE, subjectId: interviewId });
}
