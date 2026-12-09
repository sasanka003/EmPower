import type { Metadata } from "next";
import { JobPage } from "@emlynk/hiring/web";

export const metadata: Metadata = { title: "Job" };

export default function Page(props: PageProps<"/[org]/jobs/[jobId]">) {
  return <JobPage {...props} />;
}
