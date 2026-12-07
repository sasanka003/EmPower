import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthForm, AuthFormSkeleton } from "@emlynk/ui/shell/auth-form";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { next, link } = await searchParams;
  const initial = link === "expired" ? { error: "That link has expired or was already used. Sign in, or reset your password for a new one." } : link === "invalid" ? { error: "That link isn't valid." } : {};
  return (
    <AuthForm
      title="Sign in"
      description="Use the email your organization invited."
      action={signIn}
      fields={[
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
      ]}
      hidden={typeof next === "string" ? { next } : undefined}
      submit="Sign in"
      pendingLabel="Signing in…"
      initial={initial}
      footer={{ href: "/forgot", label: "Forgot your password?" }}
    />
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <LoginForm searchParams={searchParams} />
    </Suspense>
  );
}
