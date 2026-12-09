import type { Metadata } from "next";
import { ApplicationPage } from "@emlynk/hiring/web";

export const metadata: Metadata = { title: "Candidate" };

export default function Page(props: PageProps<"/[org]/jobs/[jobId]/applications/[applicationId]">) {
  return <ApplicationPage {...props} />;
}
