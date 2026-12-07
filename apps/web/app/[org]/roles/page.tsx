import type { Metadata } from "next";
import { RolesPage } from "@emlynk/identity/web";

export const metadata: Metadata = { title: "Roles" };

export default function Page(props: PageProps<"/[org]/roles">) {
  return <RolesPage {...props} />;
}
