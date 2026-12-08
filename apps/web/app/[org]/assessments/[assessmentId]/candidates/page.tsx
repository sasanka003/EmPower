import type { Metadata } from "next";
import { AssessmentCandidatesPage } from "@emlynk/assessments/web";

export const metadata: Metadata = { title: "Assessment candidates" };

export default function Page(props: PageProps<"/[org]/assessments/[assessmentId]/candidates">) {
  return <AssessmentCandidatesPage {...props} />;
}
