import type { Metadata } from "next";
import { PickPage } from "@emlynk/interviews/web";

export const metadata: Metadata = { title: "Choose your interview time", robots: { index: false } };

export default function Page(props: PageProps<"/c/[org]/interviews/[token]">) {
  return <PickPage {...props} />;
}
