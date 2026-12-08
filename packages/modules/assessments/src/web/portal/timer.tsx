"use client";

import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@emlynk/ui/lib/utils";

const WARN_AT_MINUTES = [5, 1];

/**
 * Time left until the server's deadline. The browser's clock may be off, so
 * it counts from the server's "now" at page load. Expiry here only hurries
 * the submission along: the server finalizes the attempt either way.
 */
export function Timer({ deadlineAt, serverNow, onWarning, onExpire }: { deadlineAt: string; serverNow: string; onWarning: (minutes: number) => void; onExpire: () => void }) {
  const skew = useRef<number | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const warned = useRef(new Set<number>());
  const expired = useRef(false);
  const handlers = useRef({ onWarning, onExpire });
  useEffect(() => {
    handlers.current = { onWarning, onExpire };
  });

  useEffect(() => {
    skew.current ??= Date.parse(serverNow) - Date.now();
    const tick = () => {
      const ms = Date.parse(deadlineAt) - (Date.now() + skew.current!);
      setLeft(Math.max(0, ms));
      for (const m of WARN_AT_MINUTES) {
        if (ms <= m * 60_000 && ms > 0 && !warned.current.has(m)) {
          warned.current.add(m);
          handlers.current.onWarning(m);
        }
      }
      if (ms <= 0 && !expired.current) {
        expired.current = true;
        handlers.current.onExpire();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadlineAt, serverNow]);

  const urgent = left !== null && left <= 5 * 60_000;
  return (
    <div
      role="timer"
      aria-label="Time left"
      className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm tabular-nums", urgent ? "border-brand-accent text-brand-accent" : "border-brand-border")}
    >
      <Clock className="size-4" aria-hidden />
      {left === null ? "--:--" : format(left)}
    </div>
  );
}

function format(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
