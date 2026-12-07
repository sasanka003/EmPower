import type { Metadata } from "next";
import { AuthForm } from "@emlynk/ui/shell/auth-form";
import { sendReset } from "../actions";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPage() {
  return (
    <AuthForm
      title="Reset your password"
      description="We'll email you a link to choose a new one."
      action={sendReset}
      fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]}
      submit="Send reset link"
      pendingLabel="Sending…"
      footer={{ href: "/login", label: "Back to sign in" }}
    />
  );
}
