"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@emlynk/auth/next";
import { emailSchema, uuidSchema } from "@emlynk/core";
import { inviteOwner } from "@emlynk/identity/system";
import { applyKitInput, createOrgInput } from "@emlynk/platform/domain";
import { applyStarterKit, createOrganization, setOrgModule, setOrgStatus } from "@emlynk/platform/system";
import type { FormState } from "@emlynk/ui/shell/auth-form";
import { operatorAction } from "@/lib/operator";

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.object({ email: z.email(), password: z.string().min(1) }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter your email and password." };
  const { error } = await (await getDb()).auth.signInWithPassword(parsed.data);
  if (error) return { error: error.status === 429 ? "Too many attempts. Try again in a few minutes." : "Email or password is incorrect." };
  redirect("/");
}

export async function signOut(): Promise<void> {
  await (await getDb()).auth.signOut();
  redirect("/login");
}

/** Creates the organization with its system roles and kernel modules. Returns its id. */
export const createOrgAction = operatorAction(createOrgInput, (_op, _scope, input) => createOrganization(input));

export const setModuleAction = operatorAction(z.object({ moduleKey: z.string().min(1), enabled: z.boolean() }), async (op, orgId, input) => {
  await setOrgModule(uuidSchema.parse(orgId), input.moduleKey, input.enabled, op.id);
});

export const setStatusAction = operatorAction(z.object({ status: z.enum(["active", "suspended"]) }), async (_op, orgId, input) => {
  await setOrgStatus(uuidSchema.parse(orgId), input.status);
});

export const inviteOwnerAction = operatorAction(
  z.object({ email: emailSchema, fullName: z.string().trim().min(1, "Enter their name.").max(120) }),
  (_op, orgId, input) => inviteOwner({ orgId: uuidSchema.parse(orgId), ...input }),
);

/** Queues each module's import of the kit; the worker does the importing. Returns the modules queued. */
export const applyKitAction = operatorAction(applyKitInput, (op, orgId, input) => applyStarterKit(uuidSchema.parse(orgId), input.kitId, op.id));
