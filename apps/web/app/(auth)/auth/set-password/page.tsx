import { Suspense } from "react";
import type { Metadata } from "next";
import { requireSessionUser } from "@emlynk/auth/next";
import { AuthForm, AuthFormSkeleton } from "@emlynk/ui/shell/auth-form";
import { setPassword } from "../../actions";

export const metadata: Metadata = { title: "Choose a password" };

/** Reached from an invite or reset link, after /auth/confirm has signed the person in. */
async function SetPasswordForm() {
  const user = await requireSessionUser("/auth/set-password");
  return (
    <AuthForm
      title="Choose a password"
      description={`For ${user.email}. Use at least 10 characters.`}
      action={setPassword}
      fields={[
        { name: "password", label: "New password", type: "password", autoComplete: "new-password" },
        { name: "confirm", label: "Confirm password", type: "password", autoComplete: "new-password" },
      ]}
      submit="Save password"
      pendingLabel="Saving…"
    />
  );
}

export default function SetPasswordPage() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <SetPasswordForm />
    </Suspense>
  );
}
