import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CalendarClock, CheckCircle2, Clock, ListChecks } from "lucide-react";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { requirePortalCandidate } from "@emlynk/talent";
import { brandButtonLarge, brandEyebrow, brandPanel } from "@emlynk/ui/shell/brand-classes";
import { Markdown } from "@emlynk/ui/shell/markdown";
import { formatDuration, formatInZone, formatMarks } from "../../domain";
import { getCandidateAssessment } from "../../server/system/portal";
import { StartForm } from "./start-form";

type Props = RoutePageProps<{ org: string; assessmentId: string }>;

/** An assessment's guidelines and the Start button, or where the candidate's attempt stands. */
export async function PortalAssessmentPage({ params }: Props) {
  await connection(); // open, closed and deadlines depend on the clock
  const { org: slug, assessmentId } = await params;
  if (!uuidSchema.safeParse(assessmentId).success) notFound();
  const { org, candidate } = await requirePortalCandidate(slug, `/assessments/${assessmentId}`);
  const a = await getCandidateAssessment({ orgId: org.id, candidateId: candidate.id }, assessmentId);
  if (!a) notFound();
  const { view } = a;

  const rules = [
    { icon: Clock, text: `You'll have ${formatDuration(view.durationMinutes)}. The timer starts when you press Start and can't be paused.` },
    { icon: ListChecks, text: "Answers save as you type. Move between tasks at any time." },
    { icon: CalendarClock, text: "When time runs out, the work you've saved is submitted for you." },
  ];

  return (
    <article className="grid gap-8">
      <div className="grid gap-3">
        <p className={brandEyebrow}>{org.name} assessment</p>
        <h1 className="font-heading text-3xl font-bold text-white">{view.title}</h1>
        {view.description && <p className="text-lg text-brand-muted">{view.description}</p>}
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Fact label="Duration">{formatDuration(view.durationMinutes)}</Fact>
          <Fact label="Tasks">{view.tasks.length}</Fact>
          <Fact label="Marks">{formatMarks(view.totalMarks)}</Fact>
          {a.closesAt && a.state !== "submitted" && <Fact label="Closes">{formatInZone(a.closesAt, org)}</Fact>}
        </dl>
      </div>

      {a.state === "submitted" ? (
        <section className={`${brandPanel} flex gap-3`}>
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-brand-accent" aria-hidden />
          <div className="grid gap-1">
            <h2 className="font-semibold text-white">Submitted</h2>
            <p className="text-sm text-brand-muted">
              {a.attempt?.status === "auto_submitted" ? "Time ran out, so the work you'd saved was submitted" : "We received your answers"}
              {a.attempt?.submittedAt && ` on ${formatInZone(a.attempt.submittedAt, org)}`}. {org.name} will be in touch about the next steps.
            </p>
          </div>
        </section>
      ) : (
        <>
          {view.guidelinesMd.trim() && (
            <section className={brandPanel}>
              <h2 className="mb-4 font-heading text-lg font-semibold text-white">Guidelines</h2>
              <Markdown images={a.images}>{view.guidelinesMd}</Markdown>
            </section>
          )}
          {a.state === "in_progress" && a.attempt ? (
            <div className="flex flex-wrap items-center gap-4">
              <Link href={`/assessments/${assessmentId}/take`} className={brandButtonLarge}>
                Continue the assessment
              </Link>
              <p className="text-sm text-brand-muted">Your time ends at {formatInZone(a.attempt.deadlineAt, org)}.</p>
            </div>
          ) : a.state === "open" ? (
            <section className={`${brandPanel} grid gap-5`}>
              <h2 className="font-heading text-lg font-semibold text-white">Before you start</h2>
              <ul className="grid gap-4">
                {rules.map((rule) => (
                  <li key={rule.text} className="flex gap-3 text-[15px]">
                    <rule.icon className="mt-0.5 size-5 shrink-0 text-brand-accent" aria-hidden />
                    <span>{rule.text}</span>
                  </li>
                ))}
              </ul>
              <StartForm slug={slug} assessmentId={assessmentId} />
            </section>
          ) : (
            <p className={`${brandPanel} text-sm text-brand-muted`}>
              {a.state === "not_open"
                ? `This assessment isn't open yet. ${org.name} will let you know when you can start.`
                : `This assessment is closed. Contact ${org.name} if you think that's a mistake.`}
            </p>
          )}
        </>
      )}
    </article>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="text-brand-muted">{label}</dt>
      <dd className="font-medium text-white">{children}</dd>
    </div>
  );
}
