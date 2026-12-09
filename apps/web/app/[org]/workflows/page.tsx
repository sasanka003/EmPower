import type { Metadata } from "next";
import { WorkflowsPage } from "@emlynk/hiring/web";

export const metadata: Metadata = { title: "Workflows" };

export default function Page(props: PageProps<"/[org]/workflows">) {
  return <WorkflowsPage {...props} />;
}
