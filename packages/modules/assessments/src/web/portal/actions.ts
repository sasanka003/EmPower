"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { isAppError, logger, parseInput } from "@emlynk/core";
import { getPortalCandidateForAction } from "@emlynk/talent";
import {
  attemptRef,
  materialInput,
  recordEventsInput,
  responseFileInput,
  responseUploadInput,
  saveResponseInput,
  startAttemptInput,
} from "../../domain";
import { AttemptClosedError } from "../../server/system/attempts";
import {
  confirmResponseUpload,
  materialUrl,
  prepareResponseUpload,
  recordEvents,
  removeResponseFile,
  saveResponse,
  startAttempt,
  submitAttempt,
  type Who,
} from "../../server/system/portal";

/**
 * The candidate portal's Server Actions for taking an assessment. The org
 * slug is bound by the page (from the host); the candidate always comes from
 * the session, never from the input.
 */

export type PortalResult<T> = { ok: true; data: T } | { ok: false; error: string; closed?: true };

async function run<S extends z.ZodType, T>(slug: string, schema: S, raw: unknown, fn: (who: Who, input: z.output<S>) => Promise<T>): Promise<PortalResult<T>> {
  try {
    const portal = await getPortalCandidateForAction(slug);
    if (!portal) return { ok: false, error: "You've been signed out. Sign in again to continue; your saved work is kept." };
    const data = await fn({ orgId: portal.org.id, candidateId: portal.candidate.id }, parseInput(schema, raw));
    return { ok: true, data };
  } catch (error) {
    if (error instanceof AttemptClosedError) return { ok: false, error: error.message, closed: true };
    if (isAppError(error) && error.code !== "internal") return { ok: false, error: error.message };
    logger.error("portal assessment action failed", { error: isAppError(error) ? (error.cause ?? error) : error });
    return { ok: false, error: "Something went wrong on our side. Your saved work is safe; try again." };
  }
}

export type StartState = { error?: string };

/** The "Start" form: starts (or resumes) the attempt and opens it. */
export async function startAction(slug: string, _prev: StartState, formData: FormData): Promise<StartState> {
  const userAgent = (await headers()).get("user-agent");
  const result = await run(slug, startAttemptInput, Object.fromEntries(formData), (who, input) => startAttempt(who, input.assessmentId, userAgent));
  if (!result.ok) return { error: result.error };
  redirect(`/assessments/${formData.get("assessmentId")}/take`);
}

export async function saveAction(slug: string, input: z.input<typeof saveResponseInput>) {
  return run(slug, saveResponseInput, input, async (who, i) => {
    await saveResponse(who, i);
    return { savedAt: new Date().toISOString() };
  });
}

export async function eventsAction(slug: string, input: z.input<typeof recordEventsInput>) {
  return run(slug, recordEventsInput, input, (who, i) => recordEvents(who, i.attemptId, i.events));
}

export async function startUploadAction(slug: string, input: z.input<typeof responseUploadInput>) {
  return run(slug, responseUploadInput, input, prepareResponseUpload);
}

export async function confirmUploadAction(slug: string, input: z.input<typeof responseFileInput>) {
  return run(slug, responseFileInput, input, confirmResponseUpload);
}

export async function removeFileAction(slug: string, input: z.input<typeof responseFileInput>) {
  return run(slug, responseFileInput, input, removeResponseFile);
}

export async function materialAction(slug: string, input: z.input<typeof materialInput>) {
  return run(slug, materialInput, input, async (who, i) => ({ url: await materialUrl(who, i) }));
}

export async function submitAction(slug: string, input: z.input<typeof attemptRef>) {
  return run(slug, attemptRef, input, (who, i) => submitAttempt(who, i.attemptId));
}
