import type { Metadata } from "next";
import { JobInterviewsPage } from "@emlynk/interviews/web";

export const metadata: Metadata = { title: "Job interviews" };

export default function Page(props: PageProps<"/[org]/jobs/[jobId]/interviews">) {
  return <JobInterviewsPage {...props} />;
}
