import type { Metadata } from "next";
import { CandidatesPage } from "@emlynk/talent/web";

export const metadata: Metadata = { title: "Candidates" };

export default function Page(props: PageProps<"/[org]/talent">) {
  return <CandidatesPage {...props} />;
}
