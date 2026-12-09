import "server-only";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import type { InterviewMode, InterviewStatus } from "../../domain";

export const db = () => createServiceClient().schema("interviews");

export const INTERVIEW_COLUMNS =
  "id, organization_id, application_id, candidate_id, job_id, step_id, status, slot_id, starts_at, ends_at, mode, location, meeting_url, instructions, ics_sequence, notes, created_at";

export type InterviewRow = {
  id: string;
  organization_id: string;
  application_id: string;
  candidate_id: string;
  job_id: string;
  step_id: string | null;
  status: string;
  slot_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  mode: string | null;
  location: string;
  meeting_url: string;
  instructions: string;
  ics_sequence: number;
  notes: string;
  created_at: string;
};

export type Interview = {
  id: string;
  orgId: string;
  applicationId: string;
  candidateId: string;
  jobId: string;
  stepId: string | null;
  status: InterviewStatus;
  slotId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  mode: InterviewMode | null;
  location: string;
  meetingUrl: string;
  instructions: string;
  icsSequence: number;
  notes: string;
  createdAt: string;
};

export const toInterview = (r: InterviewRow): Interview => ({
  id: r.id,
  orgId: r.organization_id,
  applicationId: r.application_id,
  candidateId: r.candidate_id,
  jobId: r.job_id,
  stepId: r.step_id,
  status: r.status as InterviewStatus,
  slotId: r.slot_id,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  mode: r.mode as InterviewMode | null,
  location: r.location,
  meetingUrl: r.meeting_url,
  instructions: r.instructions,
  icsSequence: r.ics_sequence,
  notes: r.notes,
  createdAt: r.created_at,
});

export async function interviewById(id: string): Promise<Interview | null> {
  const r = unwrap(await db().from("interviews").select(INTERVIEW_COLUMNS).eq("id", id).maybeSingle());
  return r ? toInterview(r) : null;
}

/** Tells hiring's timeline (and anyone else listening) what happened. */
export async function publishUpdate(orgId: string, applicationId: string, text: string): Promise<void> {
  unwrap(await createServiceClient().schema("jobs").rpc("publish_event", { p_type: "interviews.updated", p_org: orgId, p_payload: { applicationId, text } }));
}
