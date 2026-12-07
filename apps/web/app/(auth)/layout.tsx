import { AuthShell } from "@emlynk/ui/shell/auth-shell";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return <AuthShell footer="EMPOWER by EMLYNK">{children}</AuthShell>;
}
