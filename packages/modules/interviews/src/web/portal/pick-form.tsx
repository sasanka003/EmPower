"use client";

import { useState, useTransition } from "react";
import { CalendarCheck } from "lucide-react";
import { brandButtonLarge } from "@emlynk/ui/shell/brand-classes";
import type { PickSlot } from "../../server/system";
import { pickSlotAction } from "../portal-actions";

export function PickForm({ slug, token, slots }: { slug: string; token: string; slots: PickSlot[] }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (booked) {
    return (
      <div className="grid justify-items-center gap-2 rounded-lg bg-brand-surface p-6 text-center" role="status">
        <CalendarCheck className="size-6" aria-hidden />
        <p className="font-heading text-lg font-semibold">You’re booked for {booked}</p>
        <p className="text-sm text-brand-muted">We’ve emailed you a calendar invitation.</p>
      </div>
    );
  }
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!choice) return setError("Choose a time.");
        setError(null);
        start(async () => {
          const result = await pickSlotAction(slug, { token, slotId: choice });
          if (result.ok) setBooked(result.when);
          else setError(result.error);
        });
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="sr-only">Available times</legend>
        {slots.map((s) => (
          <label
            key={s.id}
            className="flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-brand-surface p-4 text-sm ring-1 ring-transparent has-[:checked]:ring-brand-accent"
          >
            <span className="flex items-center gap-3">
              <input type="radio" name="slot" value={s.id} checked={choice === s.id} onChange={() => setChoice(s.id)} className="accent-brand-accent" />
              <span className="font-medium">{s.label}</span>
            </span>
            <span className="text-brand-muted">{s.place}</span>
          </label>
        ))}
      </fieldset>
      {error && (
        <p className="text-sm text-brand-accent" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={brandButtonLarge} disabled={pending} aria-busy={pending}>
        {pending ? "Booking…" : "Book this time"}
      </button>
    </form>
  );
}
