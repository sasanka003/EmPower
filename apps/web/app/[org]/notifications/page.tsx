import type { Metadata } from "next";
import { NotificationsPage } from "@emlynk/notify/web";

export const metadata: Metadata = { title: "Notifications" };

export default function Page(props: PageProps<"/[org]/notifications">) {
  return <NotificationsPage {...props} />;
}
