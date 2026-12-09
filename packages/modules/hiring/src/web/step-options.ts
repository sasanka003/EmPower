import "server-only";
import { can, type AuthContext } from "@emlynk/auth";
import { listAssessments } from "@emlynk/assessments";
import { templateOptions } from "@emlynk/notify";

export type StepOptions = { emailTemplates: { id: string; name: string }[]; assessments: { id: string; name: string }[] };

/** What a step can point at: the organization's email templates and (when switched on) assessments. */
export async function stepOptions(ctx: AuthContext): Promise<StepOptions> {
  // Effective permissions already leave out switched-off modules.
  const withAssessments = can(ctx, "assessments.assessments.view");
  const [emailTemplates, assessments] = await Promise.all([
    templateOptions(ctx),
    withAssessments ? listAssessments(ctx, { limit: 100 }).then((p) => p.items.map((a) => ({ id: a.id, name: a.title }))) : Promise.resolve([]),
  ]);
  return { emailTemplates, assessments };
}
