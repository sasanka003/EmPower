import type { Metadata } from "next";
import { EmailTemplatePage } from "@emlynk/notify/web";

export const metadata: Metadata = { title: "Email template" };

export default function Page(props: PageProps<"/[org]/email-templates/[templateId]">) {
  return <EmailTemplatePage {...props} />;
}
