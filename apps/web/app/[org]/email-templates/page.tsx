import type { Metadata } from "next";
import { EmailTemplatesPage } from "@emlynk/notify/web";

export const metadata: Metadata = { title: "Email templates" };

export default function Page(props: PageProps<"/[org]/email-templates">) {
  return <EmailTemplatesPage {...props} />;
}
