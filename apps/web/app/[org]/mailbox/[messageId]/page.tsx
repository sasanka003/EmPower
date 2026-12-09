import type { Metadata } from "next";
import { MessagePage } from "@emlynk/mailbox/web";

export const metadata: Metadata = { title: "Email" };

export default function Page(props: PageProps<"/[org]/mailbox/[messageId]">) {
  return <MessagePage {...props} />;
}
