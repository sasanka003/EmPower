import type { Metadata } from "next";
import { SettingsPage } from "@emlynk/platform/web";

export const metadata: Metadata = { title: "Settings" };

export default function Page(props: PageProps<"/[org]/settings">) {
  return <SettingsPage {...props} />;
}
