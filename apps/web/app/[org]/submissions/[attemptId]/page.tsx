import type { Metadata } from "next";
import { SubmissionPage } from "@emlynk/assessments/web";

export const metadata: Metadata = { title: "Submission" };

export default function Page(props: PageProps<"/[org]/submissions/[attemptId]">) {
  return <SubmissionPage {...props} />;
}
