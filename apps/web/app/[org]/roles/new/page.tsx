import type { Metadata } from "next";
import { RoleEditorPage } from "@emlynk/identity/web";

export const metadata: Metadata = { title: "New role" };

export default function Page(props: PageProps<"/[org]/roles/new">) {
  return <RoleEditorPage {...props} />;
}
