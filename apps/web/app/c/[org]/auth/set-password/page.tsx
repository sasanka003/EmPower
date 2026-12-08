import type { Metadata } from "next";
import { PortalSetPasswordPage } from "@emlynk/talent/web";

export const metadata: Metadata = { title: "Choose a password" };

export default function Page(props: PageProps<"/c/[org]/auth/set-password">) {
  return <PortalSetPasswordPage {...props} />;
}
