import type { Metadata } from "next";
import { WorkflowPage } from "@emlynk/hiring/web";

export const metadata: Metadata = { title: "Workflow" };

export default function Page(props: PageProps<"/[org]/workflows/[workflowId]">) {
  return <WorkflowPage {...props} />;
}
