"use client";

import { useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { toast } from "sonner";

/** The toast modules use for feedback that isn't tied to a form. */
export { toast };
import type { ActionResult, FieldErrors } from "@emlynk/core";
import { Button } from "../ui/button";
import { Label } from "../ui/label";

type Action<T> = (org: string, input: FormData) => Promise<ActionResult<T>>;

/**
 * Runs a module's Server Action (made with defineAction) from a form:
 * pending state, a success toast, field errors next to inputs, and a
 * failure toast that says what happened.
 *
 *   const form = useActionForm(inviteMember, org, { success: "Invitation sent" });
 *   <form action={form.submit}>… <FieldError errors={form.fieldErrors} name="email" />
 */
export function useActionForm<T>(
  action: Action<T>,
  org: string,
  options: { success?: string | ((data: T) => string); onSuccess?: (data: T) => void } = {},
) {
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  function submit(formData: FormData) {
    startTransition(async () => {
      const result = await action(org, formData);
      if (result.ok) {
        setFieldErrors({});
        const message = typeof options.success === "function" ? options.success(result.data) : options.success;
        if (message) toast.success(message);
        options.onSuccess?.(result.data);
      } else {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(result.error);
      }
    });
  }

  return { submit, pending, fieldErrors };
}

/** Runs an action that takes a plain object (row buttons, toggles). */
export function useAction<I, T>(action: (org: string, input: I) => Promise<ActionResult<T>>, org: string) {
  const [pending, startTransition] = useTransition();
  function run(input: I, options: { success?: string; onSuccess?: (data: T) => void } = {}) {
    startTransition(async () => {
      const result = await action(org, input);
      if (result.ok) {
        if (options.success) toast.success(options.success);
        options.onSuccess?.(result.data);
      } else {
        toast.error(result.error);
      }
    });
  }
  return { run, pending };
}

export function FieldError({ errors, name }: { errors: FieldErrors; name: string }) {
  const messages = errors[name];
  if (!messages?.length) return null;
  return (
    <p id={`${name}-error`} className="text-xs text-destructive">
      {messages[0]}
    </p>
  );
}

/** A submit button that shows a real ellipsis while pending ("Saving…"). */
export function SubmitButton({
  pending,
  pendingLabel,
  children,
  ...props
}: ComponentProps<typeof Button> & { pending: boolean; pendingLabel: string; children: ReactNode }) {
  return (
    <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>
      {pending ? pendingLabel : children}
    </Button>
  );
}

/** Label, control and its error, wired for screen readers. */
export function Field({
  label,
  name,
  errors,
  hint,
  children,
}: {
  label: string;
  name: string;
  errors: FieldErrors;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      {children}
      {hint && !errors[name]?.length && <p className="text-xs text-muted-foreground">{hint}</p>}
      <FieldError errors={errors} name={name} />
    </div>
  );
}
