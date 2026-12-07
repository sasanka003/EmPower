import type { Metadata } from "next";
import { RoleEditorPage } from "@emlynk/identity/web";

export const metadata: Metadata = { title: "Edit role" };

export default function Page(props: PageProps<"/[org]/roles/[roleId]">) {
  return <RoleEditorPage {...props} />;
}
