import type { Metadata } from "next";
import { CandidatePage } from "@emlynk/talent/web";

export const metadata: Metadata = { title: "Candidate" };

export default function Page(props: PageProps<"/[org]/talent/[candidateId]">) {
  return <CandidatePage {...props} />;
}
