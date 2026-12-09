import type { Metadata } from "next";
import { JobsPage } from "@emlynk/hiring/web";

export const metadata: Metadata = { title: "Jobs" };

export default function Page(props: PageProps<"/[org]/jobs">) {
  return <JobsPage {...props} />;
}
