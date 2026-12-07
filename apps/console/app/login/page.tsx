import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthForm, AuthFormSkeleton } from "@emlynk/ui/shell/auth-form";
import { AuthShell } from "@emlynk/ui/shell/auth-shell";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { denied } = await searchParams;
  return (
    <AuthForm
      title="EMPOWER Console"
      description="For platform operators only."
      action={signIn}
      fields={[
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
      ]}
      submit="Sign in"
      pendingLabel="Signing in…"
      initial={denied ? { error: "This account can't use the console. Sign in with an operator account." } : {}}
    />
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthShell footer="EMPOWER by EMLYNK">
      <Suspense fallback={<AuthFormSkeleton />}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}
