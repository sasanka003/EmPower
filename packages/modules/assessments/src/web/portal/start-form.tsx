"use client";

import { useActionState, useId } from "react";
import { brandButtonLarge } from "@emlynk/ui/shell/brand-classes";
import { startAction, type StartState } from "./actions";

export function StartForm({ slug, assessmentId }: { slug: string; assessmentId: string }) {
  const [state, action, pending] = useActionState<StartState, FormData>(startAction.bind(null, slug), {});
  const consentId = useId();
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <label htmlFor={consentId} className="flex items-start gap-3 text-sm">
        <input id={consentId} name="consent" type="checkbox" required className="mt-0.5 size-4 accent-brand-accent" />
        <span>I&rsquo;ve read the guidelines, and the work I submit will be my own.</span>
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-brand-accent">
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={brandButtonLarge}>
          {pending ? "Starting…" : "Start the assessment"}
        </button>
        <p className="text-sm text-brand-muted">The timer starts now.</p>
      </div>
    </form>
  );
}
