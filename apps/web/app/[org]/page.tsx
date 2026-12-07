import { HomePage } from "@emlynk/platform/web";

export default function Page(props: PageProps<"/[org]">) {
  return <HomePage {...props} />;
}
