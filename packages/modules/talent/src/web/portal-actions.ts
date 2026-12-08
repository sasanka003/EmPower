"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@emlynk/auth/next";
import { isAppError, logger, portalOrigin, safeNext } from "@emlynk/core";
import type { FormState } from "@emlynk/ui/shell/auth-form";
import { newPasswordInput } from "../domain";
import { activate, getPortalOrg, readActivation } from "../server/system";

/**
 * Candidate-portal auth. The org slug is bound by the page (from the host
 * rewrite); each action re-checks it, and the account rules live in
 * talent/system. Every action answers with a plain message, never a stack.
 */

const signInInput = z.object({ email: z.email(), password: z.string().min(1), next: z.string().optional() });

export async function portalSignIn(slug: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getPortalOrg(slug))) return { error: "This portal isn't available." };
  const parsed = signInInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter your email and password." };
  const db = await getDb();
  const { error } = await db.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
  if (error) return { error: error.status === 429 ? "Too many attempts. Try again in a few minutes." : "Email or password is incorrect." };
  redirect(safeNext(parsed.data.next));
}

export async function portalSendReset(slug: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getPortalOrg(slug))) return { error: "This portal isn't available." };
  const parsed = z.email().safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Enter a valid email address." };
  const db = await getDb();
  // The recovery email links to {{ .RedirectTo }}/auth/confirm: back to this portal.
  const { error } = await db.auth.resetPasswordForEmail(parsed.data, { redirectTo: portalOrigin(slug) });
  if (error && error.status === 429) return { error: "Too many requests. Try again in a few minutes." };
  if (error) logger.warn("portal password reset failed", { status: error.status });
  return { notice: "If that email has an account, a reset link is on its way." };
}

export async function portalSetPassword(_slug: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the password." };
  const db = await getDb();
  const { error } = await db.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { error: "Choose a password you haven't used here before." };
    if (error.code === "weak_password") return { error: "That password is too weak. Try a longer one." };
    return { error: "Your link has expired. Ask for a new one from the sign-in page." };
  }
  redirect("/");
}

/** First visit from an invitation: choose a password, or sign in to an account the email already has. */
export async function portalActivate(slug: string, token: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const org = await getPortalOrg(slug);
  if (!org) return { error: "This portal isn't available." };
  const activation = await readActivation(org.id, token);
  if (!activation) return { error: "This link has expired or was already used. Ask for a new invitation." };
  const db = await getDb();
  const email = activation.candidate.email;

  try {
    if (activation.hasAccount) {
      const password = z.string().min(1).safeParse(formData.get("password"));
      if (!password.success) return { error: "Enter your password." };
      const { data, error } = await db.auth.signInWithPassword({ email, password: password.data });
      if (error || !data.user) return { error: error?.status === 429 ? "Too many attempts. Try again in a few minutes." : "That password is incorrect." };
      await activate({ orgId: org.id, token, existingUserId: data.user.id });
    } else {
      const parsed = newPasswordInput.safeParse(Object.fromEntries(formData));
      if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the password." };
      await activate({ orgId: org.id, token, password: parsed.data.password });
      const { error } = await db.auth.signInWithPassword({ email, password: parsed.data.password });
      if (error) return { notice: "Your account is ready. Sign in to continue." };
    }
  } catch (e) {
    if (isAppError(e) && e.code !== "internal") return { error: e.message };
    logger.error("portal activation failed", { error: e });
    return { error: "Something went wrong. Please try again." };
  }
  redirect("/");
}

export async function portalSignOut(): Promise<void> {
  await (await getDb()).auth.signOut();
  redirect("/login");
}
