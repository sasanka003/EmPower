import "server-only";
import { z } from "zod";
import type { DomainEvent } from "@emlynk/module-kit";
import { recordApplicationEvent } from "../system";

const payload = z.object({ applicationId: z.uuid().optional(), text: z.string().max(500) });
const TYPES: Record<string, "assessment" | "interview"> = { "assessments.candidate_invited": "assessment", "interviews.updated": "interview" };

/** Other modules' news about an application (an assessment invite, an interview booked), shown on its timeline. */
export default async function handle(event: DomainEvent): Promise<void> {
  const p = payload.safeParse(event.payload);
  const type = TYPES[event.type];
  if (!p.success || !p.data.applicationId || !type) return;
  await recordApplicationEvent({ orgId: event.orgId, applicationId: p.data.applicationId, type, payload: { text: p.data.text } }).catch((error: unknown) => {
    // The application was deleted meanwhile: nothing to record.
    if (!(error instanceof Error && /not found|foreign key|another organization/i.test(error.message))) throw error;
  });
}
