"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@emlynk/auth/next";
import { logger } from "@emlynk/core";
import { acceptInvites } from "@emlynk/identity";
import { appOrigin } from "@emlynk/identity/system";
import type { FormState } from "@emlynk/ui/shell/auth-form";
import { safeNext } from "@/lib/hosts";

const signInInput = z.object({ email: z.email(), password: z.string().min(1), next: z.string().optional() });

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter your email and password." };

  const db = await getDb();
  const { error } = await db.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
  if (error) return { error: error.status === 429 ? "Too many attempts. Try again in a few minutes." : "Email or password is incorrect." };

  // Invitations become active memberships on the first successful sign-in.
  await acceptInvites(db).catch((e: unknown) => logger.error("accept invites failed", { error: e }));
  redirect(safeNext(parsed.data.next));
}

export async function sendReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.email().safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Enter a valid email address." };

  const db = await getDb();
  const { error } = await db.auth.resetPasswordForEmail(parsed.data, { redirectTo: appOrigin() });
  if (error && error.status === 429) return { error: "Too many requests. Try again in a few minutes." };
  if (error) logger.warn("password reset failed", { status: error.status });
  // Same answer either way: never reveal whether an account exists.
  return { notice: "If that email has an account, a reset link is on its way." };
}

const passwordInput = z
  .object({ password: z.string().min(10, "Use at least 10 characters."), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "The passwords don't match.", path: ["confirm"] });

export async function setPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = passwordInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the password." };

  const db = await getDb();
  const { error } = await db.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { error: "Choose a password you haven't used here before." };
    if (error.code === "weak_password") return { error: "That password is too weak. Try a longer one." };
    logger.warn("set password failed", { code: error.code });
    return { error: "Your link has expired. Ask for a new one." };
  }
  await acceptInvites(db).catch((e: unknown) => logger.error("accept invites failed", { error: e }));
  redirect("/");
}

export async function signOut(): Promise<void> {
  const db = await getDb();
  await db.auth.signOut();
  redirect("/login");
}
