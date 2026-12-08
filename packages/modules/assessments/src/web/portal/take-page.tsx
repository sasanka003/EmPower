import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { requirePortalCandidate } from "@emlynk/talent";
import { isWritable, type QuestionAnswers } from "../../domain";
import { getCandidateAssessment, getTakingState } from "../../server/system/portal";
import { submit } from "../../server/system/attempts";
import { Workspace } from "./workspace";

type Props = RoutePageProps<{ org: string; assessmentId: string }>;

/** The attempt in progress. Anything else goes back to the assessment's page. */
export async function PortalTakePage({ params }: Props) {
  await connection();
  const { org: slug, assessmentId } = await params;
  if (!uuidSchema.safeParse(assessmentId).success) notFound();
  const here = `/assessments/${assessmentId}`;
  const { org, candidate } = await requirePortalCandidate(slug, `${here}/take`);
  const who = { orgId: org.id, candidateId: candidate.id };

  const summary = await getCandidateAssessment(who, assessmentId);
  if (!summary?.attempt) redirect(here);
  const state = await getTakingState(who, summary.attempt.id);
  if (!state) redirect(here);
  if (!isWritable(state.attempt)) {
    // Past the deadline with the finalize job not run yet: submit now, so the candidate sees where they stand.
    if (state.attempt.status === "in_progress") await submit(state.attempt.id, true);
    redirect(here);
  }

  const { work } = state;
  return (
    <Workspace
      slug={slug}
      assessmentId={assessmentId}
      attemptId={state.attempt.id}
      view={state.view}
      images={state.images}
      deadlineAt={state.attempt.deadlineAt}
      serverNow={new Date().toISOString()}
      texts={Object.fromEntries(Object.entries(work.responses).map(([id, r]) => [id, r.text]))}
      answers={Object.fromEntries(Object.entries(work.responses).map(([id, r]) => [id, r.answers as QuestionAnswers]))}
      files={work.files}
    />
  );
}
