"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "@emlynk/ui/forms";
import type { Draft } from "../../domain";
import { saveDraftAction } from "../actions";

export type SaveStatus = "saved" | "pending" | "saving" | "error" | "conflict";

const DEBOUNCE_MS = 1000;

/**
 * Saves the draft a second after the last change, one save at a time, with
 * the revision it started from. A conflict (someone else saved) stops
 * autosaving until the page is reloaded, so nobody's work is overwritten.
 */
export function useDraftSaver(input: { org: string; assessmentId: string; revision: number; draft: Draft; enabled: boolean }) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const revision = useRef(input.revision);
  const latest = useRef(input.draft);
  const saved = useRef(input.draft);
  const inflight = useRef<Promise<boolean> | null>(null);
  const blocked = useRef(false);

  useEffect(() => {
    latest.current = input.draft;
  });

  async function flush(): Promise<boolean> {
    while (inflight.current) await inflight.current;
    if (blocked.current) return false;
    if (latest.current === saved.current) return true;
    const draft = latest.current;
    setStatus("saving");
    const run = (async () => {
      const result = await saveDraftAction(input.org, { assessmentId: input.assessmentId, revision: revision.current, draft });
      if (result.ok) {
        revision.current = result.data.revision;
        saved.current = draft;
        setStatus(latest.current === draft ? "saved" : "pending");
        return true;
      }
      if (result.code === "conflict") blocked.current = true;
      setStatus(result.code === "conflict" ? "conflict" : "error");
      toast.error(result.error);
      return false;
    })();
    inflight.current = run;
    try {
      return await run;
    } finally {
      inflight.current = null;
    }
  }

  useEffect(() => {
    if (!input.enabled || input.draft === saved.current || blocked.current) return;
    setStatus((s) => (s === "saving" ? s : "pending"));
    const timer = setTimeout(() => void flush(), DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // flush reads refs; re-arming on every draft change is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input.draft, input.enabled]);

  // Don't lose the last second of typing to a closed tab.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (latest.current !== saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return { status, flush, revision: () => revision.current };
}
