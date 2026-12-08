"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import { CircleAlert, MailCheck } from "lucide-react";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

/** What an auth Server Action returns to its form. */
export type FormState = { error?: string; notice?: string };

type Field = { name: string; label: string; type: "email" | "password"; autoComplete: string };

/** One card-shaped auth form: login, forgot and set-password differ only in fields and copy. */
export function AuthForm({
  title,
  description,
  action,
  fields,
  submit,
  pendingLabel,
  hidden,
  footer,
  initial = {},
}: {
  title: string;
  description: string;
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  fields: Field[];
  submit: string;
  pendingLabel: string;
  hidden?: Record<string, string>;
  footer?: { href: string; label: string };
  /** Shown before the first submit, e.g. "that link has expired". */
  initial?: FormState;
}) {
  const [state, formAction, pending] = useActionState(action, initial);
  // Unique per form: Next keeps recently visited pages mounted (hidden), so plain ids would collide.
  const uid = useId();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-xl">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4">
          {Object.entries(hidden ?? {}).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          {fields.map((f, i) => (
            <div key={f.name} className="grid gap-2">
              <Label htmlFor={`${uid}-${f.name}`}>{f.label}</Label>
              <Input id={`${uid}-${f.name}`} name={f.name} type={f.type} autoComplete={f.autoComplete} required autoFocus={i === 0} />
            </div>
          ))}
          {state.error && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertDescription>{state.error}</AlertDescription>
            </Alert>
          )}
          {state.notice && (
            <Alert>
              <MailCheck />
              <AlertDescription>{state.notice}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" disabled={pending}>
            {pending ? pendingLabel : submit}
          </Button>
          {footer && (
            <Link href={footer.href} className="text-center text-sm text-muted-foreground underline-offset-4 hover:underline">
              {footer.label}
            </Link>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

export function AuthFormSkeleton() {
  return <div className="h-80 animate-pulse rounded-xl bg-card/60" aria-hidden />;
}
