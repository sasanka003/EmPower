import type { Metadata } from "next";
import { PortalActivatePage } from "@emlynk/talent/web";

export const metadata: Metadata = { title: "Set up your account" };

export default function Page(props: PageProps<"/c/[org]/activate/[token]">) {
  return <PortalActivatePage {...props} />;
}
