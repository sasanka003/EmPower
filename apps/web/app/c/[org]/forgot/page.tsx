import type { Metadata } from "next";
import { PortalForgotPage } from "@emlynk/talent/web";

export const metadata: Metadata = { title: "Reset password" };

export default function Page(props: PageProps<"/c/[org]/forgot">) {
  return <PortalForgotPage {...props} />;
}
