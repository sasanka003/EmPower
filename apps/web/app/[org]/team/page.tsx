import type { Metadata } from "next";
import { TeamPage } from "@emlynk/identity/web";

export const metadata: Metadata = { title: "Team" };

export default function Page(props: PageProps<"/[org]/team">) {
  return <TeamPage {...props} />;
}
