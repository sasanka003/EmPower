import type { Metadata } from "next";
import { PortalLoginPage } from "@emlynk/talent/web";

export const metadata: Metadata = { title: "Sign in" };

export default function Page(props: PageProps<"/c/[org]/login">) {
  return <PortalLoginPage {...props} />;
}
