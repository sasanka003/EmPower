"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { QuestionAnswers } from "../../domain";
import { eventsAction, saveAction, type PortalResult } from "./actions";

export type SaveState = "saved" | "dirty" | "saving" | "error";
type Payload = { text: string } | { answers: QuestionAnswers };

const DEBOUNCE_MS = 1500;
const RETRY_MS = 5000;

/**
 * Debounced autosave per task. A failed save is retried every few seconds;
 * `onClosed` runs when the server says time is up.
 */
export function useAutosave(slug: string, attemptId: string, onClosed: (message: string) => void) {
  const [state, setState] = useState<Record<string, SaveState>>({});
  const pending = useRef(new Map<string, Payload>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const closed = useRef(false);
  const retry = useRef<(taskId: string) => void>(() => {});

  const save = useCallback(
    async (taskId: string): Promise<boolean> => {
      clearTimeout(timers.current.get(taskId));
      const payload = pending.current.get(taskId);
      if (!payload || closed.current) return true;
      pending.current.delete(taskId);
      setState((s) => ({ ...s, [taskId]: "saving" }));
      let result: PortalResult<unknown>;
      try {
        result = await saveAction(slug, { attemptId, taskId, ...payload });
      } catch {
        result = { ok: false, error: "offline" };
      }
      if (result.ok) {
        setState((s) => ({ ...s, [taskId]: pending.current.has(taskId) ? "dirty" : "saved" }));
        return true;
      }
      if (result.closed) {
        closed.current = true;
        onClosed(result.error);
        return false;
      }
      if (!pending.current.has(taskId)) pending.current.set(taskId, payload);
      setState((s) => ({ ...s, [taskId]: "error" }));
      timers.current.set(taskId, setTimeout(() => retry.current(taskId), RETRY_MS));
      return false;
    },
    [slug, attemptId, onClosed],
  );
  useEffect(() => {
    retry.current = (taskId) => void save(taskId);
  }, [save]);

  const queue = useCallback(
    (taskId: string, payload: Payload, delay = DEBOUNCE_MS) => {
      pending.current.set(taskId, payload);
      setState((s) => ({ ...s, [taskId]: "dirty" }));
      clearTimeout(timers.current.get(taskId));
      timers.current.set(taskId, setTimeout(() => void save(taskId), delay));
    },
    [save],
  );

  /** Saves everything waiting. True when all of it reached the server. */
  const flushAll = useCallback(async () => {
    const results = await Promise.all([...pending.current.keys()].map((id) => save(id)));
    return results.every(Boolean) && pending.current.size === 0;
  }, [save]);

  // Leaving the tab: save now rather than after the debounce. Closing it with unsaved work: ask first.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flushAll();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current.size > 0 && !closed.current) e.preventDefault();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [flushAll]);

  return { state, queue, save, flushAll, stop: () => (closed.current = true) };
}

type ProctorEvent = { type: "tab_hidden" | "tab_visible" | "blur" | "focus" | "paste"; at: string; payload?: Record<string, string | number> };

/**
 * Light proctoring for the reviewer's timeline: tab switches, focus and the
 * size of pastes (never their content). Nothing is blocked.
 */
export function useProctoring(slug: string, attemptId: string) {
  const queue = useRef<ProctorEvent[]>([]);
  const record = useCallback((type: ProctorEvent["type"], payload?: ProctorEvent["payload"]) => {
    queue.current.push({ type, at: new Date().toISOString(), payload });
  }, []);

  useEffect(() => {
    const flush = () => {
      if (!queue.current.length) return;
      const events = queue.current.splice(0, 100);
      eventsAction(slug, { attemptId, events }).then(
        (r) => !r.ok && !r.closed && queue.current.unshift(...events),
        () => queue.current.unshift(...events),
      );
    };
    const onVisibility = () => {
      record(document.visibilityState === "hidden" ? "tab_hidden" : "tab_visible");
      if (document.visibilityState === "hidden") flush();
    };
    const onBlur = () => record("blur");
    const onFocus = () => record("focus");
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    const interval = setInterval(flush, 15_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      clearInterval(interval);
      flush();
    };
  }, [slug, attemptId, record]);

  return record;
}
