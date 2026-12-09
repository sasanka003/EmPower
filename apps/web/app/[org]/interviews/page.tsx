import type { Metadata } from "next";
import { InterviewsPage } from "@emlynk/interviews/web";

export const metadata: Metadata = { title: "Interviews" };

export default function Page(props: PageProps<"/[org]/interviews">) {
  return <InterviewsPage {...props} />;
}
