import type { Metadata } from "next";
import { AuditPage } from "@emlynk/identity/web";

export const metadata: Metadata = { title: "Audit log" };

export default function Page(props: PageProps<"/[org]/audit">) {
  return <AuditPage {...props} />;
}
