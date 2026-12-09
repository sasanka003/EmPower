import "server-only";
import type { z } from "zod";
import { AppError, mutation, orgTag, type Mutation } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import { slotTimes, type InterviewMode, type slotRef, type slotsInput } from "../domain";

export const interviewsTag = (orgId: string, jobId: string) => orgTag(orgId, "interviews", "job", jobId);

export type Slot = {
  id: string;
  stepId: string | null;
  startsAt: string;
  endsAt: string;
  mode: InterviewMode;
  location: string;
  meetingUrl: string;
  status: "open" | "booked" | "cancelled";
  panel: string[];
};

/** A job's slots from a day ago on, soonest first (at most 200). */
export async function listSlots(ctx: AuthContext, jobId: string): Promise<Slot[]> {
  const rows = unwrap(
    await ctx.db
      .schema("interviews")
      .from("slots")
      .select("id, step_id, starts_at, ends_at, mode, location, meeting_url, status, slot_panel(user_id)")
      .eq("organization_id", ctx.org.id)
      .eq("job_id", jobId)
      .neq("status", "cancelled")
      .gt("starts_at", new Date(Date.now() - 86_400_000).toISOString())
      .order("starts_at")
      .limit(200),
  );
  return rows.map((r) => ({
    id: r.id,
    stepId: r.step_id,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    mode: r.mode as InterviewMode,
    location: r.location,
    meetingUrl: r.meeting_url,
    status: r.status as Slot["status"],
    panel: (r.slot_panel as { user_id: string }[]).map((p) => p.user_id),
  }));
}

/** Opens back-to-back slots, with the same panel, in the organization's time zone. */
export async function createSlots(ctx: AuthContext, input: z.output<typeof slotsInput>): Promise<Mutation<{ created: number }>> {
  requirePermission(ctx, "interviews.interviews.manage");
  const times = slotTimes(input, ctx.org.timeZone);
  if (new Date(times[0]!.startsAt).getTime() <= Date.now()) throw AppError.invalid("Choose a time in the future.", { start: ["Choose a time in the future."] });
  const { data, error } = await ctx.db
    .schema("interviews")
    .from("slots")
    .insert(
      times.map((t) => ({
        organization_id: ctx.org.id,
        job_id: input.jobId,
        step_id: input.stepId,
        starts_at: t.startsAt,
        ends_at: t.endsAt,
        mode: input.mode,
        location: input.mode === "in_person" ? input.location : "",
        meeting_url: input.mode === "online" ? input.meetingUrl : "",
        instructions: input.instructions,
        created_by: ctx.user.id,
      })),
    )
    .select("id");
  if (error) throw toAppError(error);
  if (input.panel.length) {
    const { error: panelError } = await ctx.db
      .schema("interviews")
      .from("slot_panel")
      .insert(data.flatMap((s) => input.panel.map((user_id) => ({ slot_id: s.id, organization_id: ctx.org.id, user_id }))));
    if (panelError) {
      await ctx.db.schema("interviews").from("slots").delete().in("id", data.map((s) => s.id));
      throw toAppError(panelError);
    }
  }
  await audit(ctx, { action: "interviews.slots_created", entity: "job", entityId: input.jobId, data: { count: data.length } });
  return mutation({ created: data.length }, [interviewsTag(ctx.org.id, input.jobId)]);
}

/** Removes an open slot. A booked one is freed by postponing or cancelling its interview. */
export async function cancelSlot(ctx: AuthContext, input: z.output<typeof slotRef>): Promise<Mutation<null>> {
  requirePermission(ctx, "interviews.interviews.manage");
  const rows = unwrap(
    await ctx.db.schema("interviews").from("slots").update({ status: "cancelled" }).eq("organization_id", ctx.org.id).eq("id", input.slotId).eq("status", "open").select("job_id"),
  );
  if (!rows.length) throw AppError.invalid("Only an open slot can be removed. Postpone or cancel the interview booked in it.");
  await audit(ctx, { action: "interviews.slot_cancelled", entity: "slot", entityId: input.slotId });
  return mutation(null, [interviewsTag(ctx.org.id, rows[0]!.job_id)]);
}
