import type { Metadata } from "next";
import { SubmissionsPage } from "@emlynk/assessments/web";

export const metadata: Metadata = { title: "Submissions" };

export default function Page(props: PageProps<"/[org]/submissions">) {
  return <SubmissionsPage {...props} />;
}
