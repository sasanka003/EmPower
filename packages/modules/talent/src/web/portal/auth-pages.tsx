import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@emlynk/auth/next";
import { firstParam, safeNext, type RoutePageProps } from "@emlynk/core";
import { AuthForm, AuthFormSkeleton } from "@emlynk/ui/shell/auth-form";
import { requirePortalOrg, resolvePortal } from "../../server/portal";
import { readActivation } from "../../server/system";
import { portalActivate, portalSendReset, portalSetPassword, portalSignIn } from "../portal-actions";

/** Portal sign-in. Portal paths carry no /c/<org> prefix: the host says which org. */
export function PortalLoginPage(props: RoutePageProps) {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <Login {...props} />
    </Suspense>
  );
}

async function Login({ params, searchParams }: RoutePageProps) {
  const [{ org: slug }, sp] = await Promise.all([params, searchParams]);
  const resolved = await resolvePortal(slug);
  const next = firstParam(sp.next);
  if (resolved.status === "ok") redirect(safeNext(next));
  const org = resolved.org;
  const link = firstParam(sp.link);
  const initial =
    firstParam(sp.account) === "other"
      ? { error: `The account you're signed in with isn't connected to ${org.name}. Sign in with the email your invitation was sent to.` }
      : link === "expired"
        ? { error: "That link has expired or was already used. Sign in, or reset your password for a new one." }
        : link === "invalid"
          ? { error: "That link isn't valid." }
          : {};
  return (
    <AuthForm
      title={`Sign in to ${org.name}`}
      description="Use the email your invitation was sent to."
      action={portalSignIn.bind(null, slug)}
      fields={[
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
      ]}
      hidden={next ? { next } : undefined}
      submit="Sign in"
      pendingLabel="Signing in…"
      initial={initial}
      footer={{ href: "/forgot", label: "Forgot your password?" }}
    />
  );
}

export function PortalForgotPage(props: RoutePageProps) {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <Forgot {...props} />
    </Suspense>
  );
}

async function Forgot({ params }: RoutePageProps) {
  const { org: slug } = await params;
  await requirePortalOrg(slug);
  return (
    <AuthForm
      title="Reset your password"
      description="We'll email you a link to choose a new one."
      action={portalSendReset.bind(null, slug)}
      fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]}
      submit="Send reset link"
      pendingLabel="Sending…"
      footer={{ href: "/login", label: "Back to sign in" }}
    />
  );
}

export function PortalSetPasswordPage(props: RoutePageProps) {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <SetPassword {...props} />
    </Suspense>
  );
}

async function SetPassword({ params }: RoutePageProps) {
  const { org: slug } = await params;
  await requirePortalOrg(slug);
  if (!(await getSessionUser())) redirect("/login?link=expired");
  return (
    <AuthForm
      title="Choose a new password"
      description="At least 10 characters."
      action={portalSetPassword.bind(null, slug)}
      fields={[
        { name: "password", label: "New password", type: "password", autoComplete: "new-password" },
        { name: "confirm", label: "Confirm password", type: "password", autoComplete: "new-password" },
      ]}
      submit="Save password"
      pendingLabel="Saving…"
    />
  );
}

export function PortalActivatePage(props: RoutePageProps<{ org: string; token: string }>) {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <Activate {...props} />
    </Suspense>
  );
}

async function Activate({ params }: RoutePageProps<{ org: string; token: string }>) {
  // A single-use link is checked against the clock on every visit: never prerendered.
  await connection();
  const { org: slug, token } = await params;
  const org = await requirePortalOrg(slug);
  const activation = await readActivation(org.id, token);
  if (!activation) redirect("/login?link=expired");
  const { candidate, hasAccount } = activation;

  return hasAccount ? (
    <AuthForm
      title={`Connect your account to ${org.name}`}
      description={`You already have an account for ${candidate.email}. Enter its password to connect it.`}
      action={portalActivate.bind(null, slug, token)}
      fields={[{ name: "password", label: "Password", type: "password", autoComplete: "current-password" }]}
      submit="Connect and continue"
      pendingLabel="Connecting…"
      footer={{ href: "/forgot", label: "Forgot your password?" }}
    />
  ) : (
    <AuthForm
      title={`Welcome, ${candidate.firstName}`}
      description={`Choose a password for ${candidate.email}. You'll use it to sign in to ${org.name}'s candidate portal.`}
      action={portalActivate.bind(null, slug, token)}
      fields={[
        { name: "password", label: "Password", type: "password", autoComplete: "new-password" },
        { name: "confirm", label: "Confirm password", type: "password", autoComplete: "new-password" },
      ]}
      submit="Create account"
      pendingLabel="Creating…"
    />
  );
}
