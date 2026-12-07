import { AppError, type FieldErrors } from "./errors";

/**
 * What a service returns after a write: the value plus the cache tags it made
 * stale. The transport decides how to invalidate them (updateTag in a Server
 * Action, revalidateTag in a route handler), so services stay framework-free.
 */
export type Mutation<T> = { data: T; tags: readonly string[] };

export function mutation<T>(data: T, tags: readonly string[] = []): Mutation<T> {
  return { data, tags };
}

/** What a Server Action hands back to a client component. Serializable. */
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: AppError["code"]; fieldErrors?: FieldErrors };

export function toActionError(error: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (error instanceof AppError) {
    return { ok: false, error: error.message, code: error.code, fieldErrors: error.fieldErrors };
  }
  return { ok: false, error: new AppError("internal").message, code: "internal" };
}
