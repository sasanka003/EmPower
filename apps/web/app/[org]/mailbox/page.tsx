import type { Metadata } from "next";
import { MailboxPage } from "@emlynk/mailbox/web";

export const metadata: Metadata = { title: "Mailbox" };

export default function Page(props: PageProps<"/[org]/mailbox">) {
  return <MailboxPage {...props} />;
}
