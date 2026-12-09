import type { Metadata } from "next";
import { JobStepsPage } from "@emlynk/hiring/web";

export const metadata: Metadata = { title: "Job steps" };

export default function Page(props: PageProps<"/[org]/jobs/[jobId]/steps">) {
  return <JobStepsPage {...props} />;
}
