import type { Metadata } from "next";
import { AssessmentPage } from "@emlynk/assessments/web";

export const metadata: Metadata = { title: "Assessment" };

export default function Page(props: PageProps<"/[org]/assessments/[assessmentId]">) {
  return <AssessmentPage {...props} />;
}
