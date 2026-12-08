import type { Metadata } from "next";
import { AssessmentsPage } from "@emlynk/assessments/web";

export const metadata: Metadata = { title: "Assessments" };

export default function Page(props: PageProps<"/[org]/assessments">) {
  return <AssessmentsPage {...props} />;
}
