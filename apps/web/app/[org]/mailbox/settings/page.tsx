import type { Metadata } from "next";
import { MailboxSettingsPage } from "@emlynk/mailbox/web";

export const metadata: Metadata = { title: "Mailbox settings" };

export default function Page(props: PageProps<"/[org]/mailbox/settings">) {
  return <MailboxSettingsPage {...props} />;
}
