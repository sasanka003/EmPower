import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requirePagePermission } from "@emlynk/auth/next";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { getJob } from "../server/jobs";
import { JobStepsForm } from "./job-steps-form";
import { stepOptions } from "./step-options";

export async function JobStepsPage({ params }: RoutePageProps<{ org: string; jobId: string }>) {
  const { org, jobId } = await params;
  const ctx = await requirePagePermission(org, "hiring.jobs.manage");
  if (!uuidSchema.safeParse(jobId).success) notFound();
  const [job, options] = await Promise.all([getJob(ctx, jobId), stepOptions(ctx)]);
  if (!job) notFound();
  return (
    <>
      <Link href={`/${ctx.org.slug}/jobs/${job.id}`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        {job.title}
      </Link>
      <PageHeader title="Steps" description="Only this job changes. A step with candidates in it can't be removed until they're moved." />
      <JobStepsForm org={ctx.org.slug} jobId={job.id} steps={job.steps} options={options} />
    </>
  );
}
